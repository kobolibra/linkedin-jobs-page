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
    'Nantong': '南通', 'Yantai': '烟台', 'Shijiazhuang': '石家庄',
}
CITY_ALIASES = {
    alias.casefold(): city
    for city, chinese in CHINA_CITIES.items()
    for alias in (city, chinese, chinese + '市')
}
PUNCTUATION = str.maketrans({'’': "'", '‘': "'", '‐': '-', '‑': '-', '–': '-', '—': '-'})


def normalize_title(value):
    text = unicodedata.normalize('NFKC', str(value or '')).translate(PUNCTUATION)
    return ' '.join(text.casefold().split())


def cities(market, location):
    if market in MARKET_LABELS:
        return {MARKET_LABELS[market]}
    if market != 'CN':
        return set()
    location = unicodedata.normalize('NFKC', str(location or '')).translate(PUNCTUATION)
    matches = set()
    for segment in location.split('|'):
        city = CITY_ALIASES.get(segment.split(',', 1)[0].strip().casefold())
        if city:
            matches.add(city)
    return matches


def load_grades(root):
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
    seen = set()
    for row in document['jobs']:
        req = row.get('requisitionNo')
        market = row.get('market')
        title = normalize_title(row.get('title'))
        grade = row.get('globalGrade')
        enabled = row.get('enabled')
        if (not isinstance(req, str) or not re.fullmatch(r'[0-9]+', req) or req in seen
                or market not in ('CN', 'HK', 'SG') or not title or not isinstance(grade, str)
                or not grade.strip() or not isinstance(enabled, bool)):
            raise ValueError(f'Invalid or duplicate SCB grade row: {req!r}')
        seen.add(req)
        if enabled:
            value = ' '.join(grade.casefold().split())
            for city in cities(market, row.get('city')):
                candidates[(title, city)].add(value)

    grades = {}
    for key, values in candidates.items():
        bands = sorted(
            (match[1] for value in values if (match := re.fullmatch(r'band ([1-9][0-9]*)', value))),
            key=lambda number: (len(number), number),
        )
        labels = []
        if bands:
            labels.append('Band ' + ' / '.join(bands))
        if 'managing director' in values:
            labels.append('Managing Director')
        if labels:
            grades[key] = ' / '.join(labels)
    return grades


def grade_for_job(job, grades):
    if normalize_company(job.get('company')) not in ('standard chartered', 'standard chartered singapore'):
        return None
    market = str(job.get('location') or '').upper()
    locations = cities(market, job.get('city')) or cities(market, job.get('locationRaw'))
    if len(locations) == 1:
        return grades.get((normalize_title(job.get('title')), next(iter(locations))))
    return None
