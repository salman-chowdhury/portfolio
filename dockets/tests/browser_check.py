"""Run against a local web server, built offline HTML or Pages preview on loopback."""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import sys
from zipfile import ZipFile
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
URL = sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4175/'
CAPTURE = '--screenshots' in sys.argv
FIXTURE = ROOT/'tests/fixtures/conflict.csv'


def verify_book(page, file, totals, roster, selected=False):
    with page.expect_download() as download:
        page.locator('#excel').click()
    download.value.save_as(file)
    with ZipFile(file) as z:
        assert z.testzip() is None
        assert not any('externalLink' in n for n in z.namelist())
    wb = load_workbook(file, data_only=True)
    assert wb.sheetnames == ['Summary','Dockets','Roster']
    summary = wb['Summary']
    assert [summary['B'+str(n)].value for n in range(3,8)] == totals
    assert summary['B9'].value == roster
    rows = list(wb['Dockets'].values)[1:]
    assert [round(sum(r[8] or 0 for r in rows if r[1] == s),2)
            for s in ['Included','Held','Duplicate']] == totals[:3]
    assert len([r for r in wb['Roster'].values if r[1]=='Missing']) == (roster if roster!='Off' else 0)
    if selected:
        assert rows[1][1]=='Included' and rows[1][9]=='Selected by reviewer'
    formulas = load_workbook(file)
    assert formulas['Summary']['B3'].value.startswith('=ROUND(SUMIF(')
    assert not any(c.data_type=='f' for r in formulas['Dockets'] for c in r)
    return wb


def run(page, width, folder):
    errors, sent = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type=='error' else None)
    page.on('request', lambda r: sent.append(r.url) if r.method != 'GET' else None)
    page.set_default_timeout(5000)
    page.goto(URL)
    page.evaluate('document.fonts.ready')
    f = page.locator
    expect(f('#included')).to_have_text('35 h')
    expect(f('#flag-count')).to_have_text('4')
    assert page.evaluate('document.documentElement.scrollWidth') == width
    if CAPTURE and width==1440:
        page.screenshot(path=ROOT/'docs/desktop.jpg',full_page=True,quality=83)
    expect(f('#source-line')).to_have_text('CSV line 4')
    f('#related button').first.tap()
    expect(f('#source-line')).to_have_text('CSV line 3')
    f('#flags button').nth(1).tap()
    expect(f('#source-line')).to_have_text('CSV line 6')
    expect(f('#fields .dc-missing')).to_have_text('Missing')
    if CAPTURE and width==390:
        f('#trace').screenshot(path=ROOT/'docs/mobile.jpg',quality=88)
    f('#flags button').nth(2).tap()
    expect(f('#source-line')).to_have_text('CSV line 10')
    expect(f('#fields')).to_contain_text('2026-12-09')
    wb = verify_book(page,folder/'sample.xlsx',[35,8,9,52,0],2)
    assert wb['Dockets']['A4'].value==4 and wb['Dockets']['B4'].value=='Duplicate'
    assert wb['Dockets']['A6'].value==6 and wb['Dockets']['B6'].value=='Held'
    f('#compare').uncheck()
    expect(f('#flag-count')).to_have_text('2')
    verify_book(page,folder/'no-roster.xlsx',[35,8,9,52,0],'Off')
    with page.expect_download() as template:
        f('#template').click()
    assert Path(template.value.path()).read_bytes()==(ROOT/'web/JW-204.csv').read_bytes()
    page.on('request',lambda r: sent.append(r.url) if r.url.startswith('http') else None)
    with page.expect_file_chooser() as choose:
        f('#choose').click()
    choose.value.set_files(FIXTURE)
    expect(f('#included')).to_have_text('3.25 h')
    expect(f('#switch')).to_be_hidden()
    f('#flags button').nth(1).click()
    f('#review button').first.click()
    expect(f('#included')).to_have_text('10.25 h')
    verify_book(page,folder/'chosen.xlsx',[10.25,5,0,15.25,0],'Off',True)
    f('#review button').last.click()
    expect(f('#included')).to_have_text('3.25 h')
    attack = FIXTURE.read_text().replace('Possible correction','=1+1').replace('First version','<b>source text</b>')
    f('#csv').set_input_files({'name':'text.csv','mimeType':'text/csv','buffer':attack.encode()})
    expect(f('#fields')).to_contain_text('<b>source text</b>')
    assert f('#fields b').count()==0
    wb = verify_book(page,folder/'text.xlsx',[3.25,12,0,15.25,0],'Off')
    assert wb['Dockets']['K3'].value=='=1+1'
    f('#csv').set_input_files({'name':'wrong.csv','mimeType':'text/csv','buffer':b'bad,headings'})
    expect(f('#dc-error')).to_be_visible()
    expect(f('#excel')).to_be_hidden()
    assert not errors and not sent,(errors,sent)
    f('#load').click()
    expect(f('#included')).to_have_text('35 h')
    assert page.evaluate('document.documentElement.scrollWidth')==width
    print(width,'sample, source rows, reviewer, local-only file processing and XLSX passed',flush=True)


if __name__=='__main__':
    with TemporaryDirectory() as d, sync_playwright() as api:
        browser = api.chromium.launch(executable_path=os.getenv('CHROME_PATH') or None)
        for w,h in [(320,568),(390,844),(1440,900)]:
            p = browser.new_page(viewport={'width':w,'height':h},has_touch=True,reduced_motion='reduce')
            run(p,w,Path(d))
            p.close()
        browser.close()
