"""Synthetic DOM and content-script integration checks in Chromium, with a mock worker.
Run: python tests/dom-browser.py (requires Python Playwright and Chromium).
No site visits: all documents are created in about:blank, external requests aborted,
URL context injected only into the collector. The browser extension itself is not installed.
"""
import json, os, pathlib, shutil, unittest, time
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
LIBS=['lib/levenshtein.js','lib/known-domains.js','lib/public-suffixes.js','lib/unicode-confusables.js','lib/unicode-domain.js','lib/url-analyzer.js','lib/heuristics.js','content/content-heuristics.js']
SCRIPTS=[(ROOT/f).read_text(encoding='utf-8') for f in LIBS]
MAIN=(ROOT/'content/content-main.js').read_text(encoding='utf-8')
BANNER=[(ROOT/f).read_text(encoding='utf-8') for f in ['content/banner-style.js','content/alert-banner.js']]

class DOMTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p=sync_playwright().start()
        chromium=os.environ.get('CYPHER_CHROMIUM') or shutil.which('chromium') or shutil.which('google-chrome')
        cls.browser=cls.p.chromium.launch(executable_path=chromium,headless=True,args=['--no-sandbox','--disable-background-networking','--disable-component-update','--disable-sync','--host-resolver-rules=MAP * ~NOTFOUND'])
        cls.ctx=cls.browser.new_context(service_workers='block')
        cls.ctx.route('**/*',lambda route:route.abort())
        print('Chromium:',cls.browser.version,flush=True)
    @classmethod
    def tearDownClass(cls):
        cls.ctx.close();cls.browser.close();cls.p.stop()
    def setUp(self): self.page=self.ctx.new_page()
    def tearDown(self): self.page.close()
    def prepare(self, html, url='https://portal.example/'):
        self.page.set_content(f'<!doctype html><html><head><base href="{url}"></head><body>{html}</body></html>',wait_until='domcontentloaded')
        self.page.evaluate('''({scripts,url})=>{window.testLocation=new URL(url);for(const script of scripts)new Function('location',script)(window.testLocation);}''',{'scripts':SCRIPTS,'url':url})
    def collect(self):
        return self.page.evaluate('''()=>{const p=Cypher;const indicators=p.collectContentIndicators();const lexical=p.analyzeUrl(testLocation.href);const result=p.computeRisk({lexicalIndicators:lexical.indicators,contentIndicators:indicators});return {ids:indicators.map(i=>i.id),score:result.totalScore,level:result.level,indicators:result.indicators};}''')
    def check(self,html,expected,level,score=None,url='https://portal.example/'):
        self.prepare(html,url);r=self.collect();self.assertEqual(set(r['ids']),set(expected),r);self.assertEqual(r['level'],level,r)
        if score is not None:self.assertEqual(r['score'],score,r)
    def test_ordinary_login(self): self.check('<form action="/session"><input type=password><button>Entrar</button></form>',[],'nenhum',0)
    def test_external_login_only(self): self.check('<form action="https://identity.example/"><input type=password></form>',['external-credential-form'],'baixo',14)
    def test_external_form_without_sensitive(self): self.check('<form action="https://survey.example/"><input name=topic></form>',['external-form'],'nenhum',8)
    def test_same_registrable(self): self.check('<form action="https://auth.portal.example/"><input type=password></form>',[],'nenhum',0)
    def test_distinct_hosting_tenants(self): self.check('<form action="https://b.github.io/"><input type=password></form>',['external-credential-form'],'baixo',14,url='https://a.github.io/')
    def test_formaction_and_external_association(self): self.check('<form id=f action="/ok"><button formaction="https://other.example/">Enviar</button></form><input form=f type=password>',['external-credential-form'],'baixo',14)
    def test_base_relative(self): self.check('<base href="https://other.example/"><form action="https://other.example/send"><input type=password></form>',['external-credential-form'],'baixo',14)
    def test_relative_base_updated(self):
        self.prepare('<form action="session"><input type=password></form>');self.page.evaluate("document.querySelector('base').href='https://other.example/'");r=self.collect();self.assertIn('external-credential-form',r['ids'])
    def test_empty_action_ignores_base(self):
        self.prepare('<form action=""><input type=password></form>');self.page.evaluate("document.querySelector('base').href='https://other.example/'");self.assertEqual(self.collect()['ids'],[])
    def test_sensitive_otp(self): self.check('<form action="https://other.example/"><input autocomplete="section-login one-time-code"></form>',['external-credential-form'],'baixo',14)
    def test_sensitive_card(self): self.check('<form action="https://other.example/"><input autocomplete="cc-number"></form>',['external-credential-form'],'baixo',14)
    def test_sensitive_cpf(self): self.check('<form action="https://other.example/"><input name="cpf"></form>',['external-credential-form'],'baixo',14)
    def test_insecure_action(self): self.check('<form action="http://portal.example/"><input type=password></form>',['insecure-credentials'],'medio',55)
    def test_http_credentials(self): self.check('<input type=password>',['insecure-credentials'],'medio',70,url='http://portal.example/')
    def test_hidden_password_not_credential_request(self): self.check('<form action="https://other.example/"><input type=password style="display:none"></form>',['external-form'],'nenhum',8)
    def test_hidden_metadata_not_sensitive(self): self.check('<form action="https://other.example/"><input type=hidden name=otp></form>',['external-form'],'nenhum',8)
    def test_link_mismatch(self): self.check('<a href="https://other.example/">https://portal.example/</a>',['link-destination-mismatch'],'baixo',14)
    def test_link_legitimate_same_domain(self): self.check('<a href="https://help.portal.example/">https://portal.example/</a><a href="https://other.example/">Documentação</a>',[],'nenhum',0)
    def test_mismatch_with_pressure(self): self.check('<p>Confirme agora <a href="https://other.example/">portal.example</a></p>',['link-destination-mismatch','link-pressure'],'medio',35)
    def test_shortened_link(self): self.check('<a href="https://bit.ly/synthetic">Link externo</a>',['shortened-link'],'nenhum',5)
    def test_hidden_iframe(self): self.check('<iframe src="about:blank" hidden></iframe>',['hidden-iframe'],'baixo',14)
    def test_external_iframe(self): self.check('<iframe src="https://frame.example/"></iframe>',['external-iframe'],'nenhum',5)
    def test_overlay(self): self.check('<form action="https://other.example/"><input type=password></form><a href="https://other.example/" style="position:fixed;opacity:.05;top:0;left:0;width:200px;height:100px">Continuar</a>',['external-credential-form','transparent-overlay'],'medio',40)
    def test_decorative_overlay(self): self.check('<div style="position:fixed;opacity:.05;top:0;left:0;width:200px;height:100px">Decoração</div>',[],'nenhum',0)
    def test_noninteractive_overlay(self): self.check('<a href="https://other.example/" style="position:fixed;opacity:0;pointer-events:none;top:0;left:0;width:200px;height:100px">Decorativo</a>',[],'nenhum',0)
    def test_meta_refresh(self):
        self.prepare('<form action="https://other.example/"><input type=password></form>');self.page.evaluate('''()=>{const m=document.createElement('meta');m.httpEquiv='refresh';m.content="3600; url='https://other.example/'";document.head.append(m);}''');r=self.collect();self.assertEqual(set(r['ids']),{'external-credential-form','meta-refresh-redirect'});self.assertEqual(r['score'],40)
    def test_pressure_only_login(self): self.check('<form><input type=password><p>Conta bloqueada</p></form>',['credential-pressure'],'baixo',14)
    def test_external_credential_and_pressure(self): self.check('<form action="https://other.example/"><input type=password><p>Conta bloqueada</p></form>',['external-credential-form','credential-pressure'],'medio',55)
    def test_brand_and_external(self): self.check('<title>PayPal</title><form action="https://other.example/"><input type=password></form>',['external-credential-form','credential-brand-mismatch'],'alto',80)
    def test_homograph_and_password(self): self.check('<form><input type=password></form>',['sensitive-context'],'medio',70,url='https://раураl.example/')
    def test_privacy_and_editable_text(self):
        self.prepare('<form><input type=password><textarea></textarea><div contenteditable>Conta bloqueada</div></form>');self.page.evaluate('''()=>{for(const el of document.querySelectorAll('input,textarea')){el.value='PRIVATE_MARKER';Object.defineProperty(el,'value',{get(){throw Error('read value')}});} }''');r=self.collect();self.assertEqual(r['ids'],[]);self.assertNotIn('PRIVATE_MARKER',json.dumps(r))
    def test_dynamic_banner_and_submit(self):
        self.prepare('<form id=f><input type=password><button>Entrar</button></form>')
        self.page.evaluate('''({main,banner})=>{window.messages=[];const chrome={runtime:{lastError:null,onMessage:{addListener(){}},sendMessage(m,cb){messages.push(m);const p=Cypher,a=p.analyzeUrl(testLocation.href);cb(m.type==='PG_ANALYZE_PAGE'?p.computeRisk({lexicalIndicators:a.indicators,contentIndicators:m.payload.contentIndicators}):{});}}};for(const s of banner)new Function('location','chrome',s)(testLocation,chrome);new Function('location','chrome',main)(testLocation,chrome);}''',{'main':MAIN,'banner':BANNER})
        self.assertEqual(self.page.locator('#cypher-alert-banner').count(),0)
        self.page.evaluate('''()=>{document.title='PayPal';document.querySelector('form').action='https://other.example/';}''')
        self.page.wait_for_function("!!document.getElementById('cypher-alert-banner')",timeout=5000)
        self.assertTrue(self.page.evaluate("!document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))"))
        self.page.evaluate("document.title='Portal';document.querySelector('form').action='/session'")
        self.page.wait_for_function("!document.getElementById('cypher-alert-banner')",timeout=5000)
        self.assertTrue(self.page.evaluate("document.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))"))
        self.assertNotIn('value',json.dumps(self.page.evaluate('messages')))
    def test_dynamic_link_href(self):
        self.prepare('<a href="https://portal.example/">portal.example</a>');self.assertEqual(self.collect()['ids'],[]);self.page.evaluate("document.querySelector('a').href='https://other.example/'");self.assertIn('link-destination-mismatch',self.collect()['ids'])
    def test_large_dom_bounded(self):
        self.prepare('<a href="/help">Ajuda</a>'*3000+'<form><input type=password></form>');start=time.perf_counter();r=self.collect();print(f' DOM sintético 3000 links: {(time.perf_counter()-start)*1000:.1f} ms (inclui IPC)',flush=True);self.assertEqual(r['ids'],[])

if __name__=='__main__': unittest.main(verbosity=2)
