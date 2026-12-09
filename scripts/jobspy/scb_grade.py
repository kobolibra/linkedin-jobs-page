"""Project Standard Chartered grade labels into the browser index."""

import json
import re
import unicodedata
from collections import defaultdict

from company_identity import normalize_company


SNAPSHOT = 'data/scb/global-grades.json'
RSS_STAGING = 'data/n8n/rss-latest.json'
MARKET_LABELS = {'HK': 'Hong Kong', 'SG': 'Singapore'}
CHINA_CITIES = {
    'Beijing': '北京', 'Shanghai': '上海', 'Tianjin': '天津', 'Guangzhou': '广州',
    'Shenzhen': '深圳', 'Chengdu': '成都', 'Dalian': '大连', 'Suzhou': '苏州',
    'Qingdao': '青岛', 'Hangzhou': '杭州', 'Xiamen': '厦门', 'Nanjing': '南京',
    'Wuhan': '武汉', 'Chongqing': '重庆', 'Zhuhai': '珠海', 'Foshan': '佛山',
    'Ningbo': '宁波', 'Shenyang': '沈阳', 'Changsha': '长沙', 'Xi\'an': '西安',
    'Wuxi': '无锡', 'Changzhou': '常州', 'Kunming': '昆明', 'Hefei': '合肥',
    'Jinan': '济南', 'Fuzhou': '福州', 'Zhengzhou': '郑州', 'Nanchang': '南昌',
    'Taiyuan': '太原', 'Harbin': '哈尔滨', 'Changchun': '长春', 'Haikou': '海口',
    'Wenzhou': '温州', 'Dongguan': '东莞', 'Jinhua': '金华', 'Shaoxing': '绍兴',
    'Nantong': '南通', 'Yantai': '烟台', 'Shijiazhuang': '石家庄', 'Zhoushan': '舟山',
}
CITY_ALIASES = {
    alias.casefold(): city
    for city, chinese in CHINA_CITIES.items()
    for alias in (city, chinese, chinese + '市')
}
PUNCTUATION = str.maketrans({'’': "'", '‘': "'", '‐': '-', '‑': '-', '–': '-', '—': '-'})
CITY_AREA = re.compile(r'(?:greater )?(.+?) (?:metropolitan |metro )?area')


def normalize_title(value):
    text = unicodedata.normalize('NFKC', str(value or '')).translate(PUNCTUATION)
    return ' '.join(text.casefold().split())


def cities(market, location):
    if market in MARKET_LABELS:
        return {MARKET_LABELS[market]}
    if market != 'CN':
        return set()
    matches = set()
    for segment in normalize_title(location).split('|'):
        name = segment.split(',', 1)[0].strip()
        if city := CITY_ALIASES.get(name):
            matches.add(city)
        elif area := CITY_AREA.fullmatch(name):
            for component in area[1].split('-'):
                if city := CITY_ALIASES.get(component.strip()):
                    matches.add(city)
    return matches


def load_grade_candidates(root):
    path = root / SNAPSHOT
    staging = root / RSS_STAGING
    document = None
    if staging.is_file():
        document = json.loads(staging.read_text(encoding='utf-8')).get('scbGlobalGrades')
        if document is not None:
            path = staging
    if document is None:
        if not path.is_file():
            return {}
        document = json.loads(path.read_text(encoding='utf-8'))
    if document.get('schemaVersion') != 1 or not isinstance(document.get('jobs'), list) or not document['jobs']:
        raise ValueError(f'Invalid or empty SCB grade snapshot: {path}')

    candidates = defaultdict(set)
    seen_locations = set()
    requisitions = {}
    for row in document['jobs']:
        req = row.get('requisitionNo')
        market = row.get('market')
        title = normalize_title(row.get('title'))
        grade = row.get('globalGrade')
        enabled = row.get('enabled')
        if (not isinstance(req, str) or not re.fullmatch(r'[0-9]+', req)
                or market not in ('CN', 'HK', 'SG') or not title or not isinstance(grade, str)
                or not grade.strip() or not isinstance(enabled, bool)):
            raise ValueError(f'Invalid SCB grade row: {req!r}')
        location = req, market, normalize_title(row.get('city'))
        if location in seen_locations:
            raise ValueError(f'Invalid or duplicate SCB grade location: {location!r}')
        seen_locations.add(location)
        value = ' '.join(grade.casefold().split())
        if requisitions.setdefault(req, (title, value)) != (title, value):
            raise ValueError(f'Conflicting SCB grade rows for requisition: {req!r}')
        if enabled:
            for city in cities(market, row.get('city')):
                candidates[(title, city)].add(value)

    return candidates


def grade_for_job(job, candidates):
    if normalize_company(job.get('company')) not in ('standard chartered', 'standard chartered singapore'):
        return None
    market = str(job.get('location') or '').upper()
    locations = cities(market, job.get('city')) or cities(market, job.get('locationRaw'))
    title = normalize_title(job.get('title'))
    values = {value for city in locations for value in candidates.get((title, city), ())}
    bands = sorted(
        (match[1] for value in values if (match := re.fullmatch(r'band ([1-9][0-9]*)', value))),
        key=lambda number: (len(number), number),
    )
    labels = []
    if bands:
        labels.append('Band ' + ' / '.join(bands))
    if 'managing director' in values:
        labels.append('Managing Director')
    return ' / '.join(labels) if labels else None
