from html.parser import HTMLParser
from pathlib import Path
import json
import re

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / 'data/phase2/raw/satellite-physical-parameters.html'
OUTPUT = ROOT / 'data/phase2b/natural-physical-parsed-v2.json'

def clean(value):
    return re.sub(r'\s+', ' ', value).strip()

class Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables = []
        self.table = None
        self.row = None
        self.cell = None
        self.cell_links = []
        self.cell_tag = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'table':
            self.table = {'id': attrs.get('id'), 'class': attrs.get('class'), 'rows': []}
        elif tag == 'tr' and self.table is not None:
            self.row = []
        elif tag in ('td', 'th') and self.row is not None:
            if self.cell is not None:
                self.close_cell()
            self.cell_tag = tag
            self.cell = []
            self.cell_links = []
        elif tag == 'a' and self.cell is not None:
            href = attrs.get('href')
            if href is not None:
                self.cell_links.append(href)

    def handle_startendtag(self, tag, attrs):
        if tag == 'br' and self.cell is not None:
            self.cell.append(' ')

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_entityref(self, name):
        if self.cell is not None:
            self.cell.append(f'&{name};')

    def handle_charref(self, name):
        if self.cell is not None:
            self.cell.append(f'&#{name};')

    def close_cell(self):
        if self.row is not None and self.cell is not None:
            self.row.append({'text': clean(''.join(self.cell)), 'links': self.cell_links, 'tag': self.cell_tag})
        self.cell = None
        self.cell_links = []
        self.cell_tag = None

    def handle_endtag(self, tag):
        if tag in ('td', 'th'):
            self.close_cell()
        elif tag == 'tr':
            self.close_cell()
            if self.table is not None and self.row:
                self.table['rows'].append(self.row)
            self.row = None
        elif tag == 'table':
            self.close_cell()
            if self.table is not None:
                self.tables.append(self.table)
            self.table = None
            self.row = None

parser = Tables()
html = SOURCE.read_text(encoding='utf-8')
parser.feed(html)
parser.close()
main = next(table for table in parser.tables if table['id'] == 'sat_phys_par')
data_rows = [row for row in main['rows'] if row and row[0]['tag'] == 'td']
assert len(data_rows) == 46, len(data_rows)
records = []
for index, row in enumerate(data_rows):
    assert len(row) == 12, (index, len(row), row)
    records.append({
        'rowIndex': index,
        'planet': row[0]['text'],
        'satellite': row[1]['text'],
        'code': row[2]['text'],
        'GM': {'value': row[3], 'sigma': row[4], 'ref': row[5]},
        'meanRadius': {'value': row[6], 'sigma': row[7], 'ref': row[8]},
        'meanDensity': {'value': row[9], 'sigma': row[10], 'ref': row[11]},
    })
auxiliary = [{'id': table['id'], 'class': table['class'], 'rows': table['rows']} for table in parser.tables if table['id'] != 'sat_phys_par']
result = {
    'schema': 'atlas-natural-physical-parsed/v2',
    'source': 'data/phase2/raw/satellite-physical-parameters.html',
    'records': records,
    'auxiliaryTables': auxiliary,
}
OUTPUT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(json.dumps({'records': len(records), 'auxiliaryTables': len(auxiliary), 'output': str(OUTPUT)}, ensure_ascii=False))
