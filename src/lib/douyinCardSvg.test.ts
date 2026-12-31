import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDouyinBottomFundsSvg,
  buildDouyinConceptsSvg,
  buildDouyinDeepRadarSvg,
  buildDouyinLongPosterSvg,
  buildDouyinOverviewSvg,
  buildDouyinPositionsSvg,
  buildDouyinSectorsSvg,
  buildDouyinSentimentSvg,
  buildDouyinStyleRatioSvg,
  checkDouyinSvgCompliance,
  sanitizeDouyinText,
} from './douyinCardSvg';
import { buildMarketOverview } from '../../server/fuyaoClient';
import { buildSeedMarketInput } from '../../server/seedSnapshot';

const HEADER_COPYRIGHT = '版权所有，禁止转载，分析源于：深度思考';
const HEADER_SOURCE = '数据来源：同花顺';
const FOOTER_TEXT = 'A股收盘分析系统引擎，仅供参考，不提供任何建议';

test('sanitizeDouyinText rewrites risky finance terms into neutral reader-friendly Chinese', () => {
  const raw = '建议总仓位40%-50%，偏多试错，注意弱势回避，关注个股长进**(300001)，大面率上升，量化评估阻力位3600。';
  const safe = sanitizeDouyinText(raw);
  assert.ok(!safe.includes('仓位'));
  assert.ok(!safe.includes('试错'));
  assert.ok(!safe.includes('回避'));
  assert.ok(!safe.includes('个股'));
  assert.ok(!safe.includes('大面'));
  assert.ok(!safe.includes('量化'));
  assert.ok(!safe.includes('300001'));
  assert.ok(!safe.includes('**'));
  assert.ok(safe.includes('上沿参考'));
});

test('all 8 Douyin 3:4 vertical SVG cards satisfy full content parity, branding, and OCR compliance', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const cards = [
    { name: 'overview', svg: buildDouyinOverviewSvg(payload), mustInclude: ['八大核心指数', '连板最高高度', '封板率', '综合参考水位', 'DOUYIN 01 / 08'] },
    { name: 'sentiment', svg: buildDouyinSentimentSvg(payload), mustInclude: ['五维情绪温度拆解', '连板梯队', '情景推演', 'DOUYIN 02 / 08'] },
    { name: 'sectors', svg: buildDouyinSectorsSvg(payload), mustInclude: ['TOP 10', '走弱观察行业', '资金净额', 'DOUYIN 03 / 08'] },
    { name: 'concepts', svg: buildDouyinConceptsSvg(payload), mustInclude: ['热点概念题材', '炸板分歧回落统计', '异动催化热词', 'DOUYIN 04 / 08'] },
    { name: 'positions', svg: buildDouyinPositionsSvg(payload), mustInclude: ['60 日量价通道', '五档点位温度分布', '量比', '20日成本重心', '综合参考水位', 'DOUYIN 05 / 08'] },
    { name: 'deep', svg: buildDouyinDeepRadarSvg(payload), mustInclude: ['行业近 3/5 日量价资金流斜率', '领涨方向前排分歧与低位扩散雷达', '历史相似盘面匹配统计', 'DOUYIN 06 / 08'] },
    { name: 'ratio', svg: buildDouyinStyleRatioSvg(payload), mustInclude: ['创业板 / 红利低波', '历史比值', 'DOUYIN 07 / 08'] },
    { name: 'funds', svg: buildDouyinBottomFundsSvg(payload), mustInclude: ['历次低位规律指标清单', '股指期货多空持仓与变化', '四维资金流向', 'DOUYIN 08 / 08'] },
  ];

  for (const card of cards) {
    assert.ok(card.svg.startsWith('<?xml version="1.0"'), `${card.name} XML header`);
    assert.ok(card.svg.includes('viewBox="0 0 1080 1440"'), `${card.name} must be 3:4 (1080x1440)`);
    assert.ok(card.svg.includes(HEADER_COPYRIGHT), `${card.name} copyright`);
    assert.ok(card.svg.includes(HEADER_SOURCE), `${card.name} source`);
    assert.ok(card.svg.includes(FOOTER_TEXT), `${card.name} footer`);
    assert.ok(!card.svg.includes('NaN'), `${card.name} must not contain NaN`);
    for (const phrase of card.mustInclude) {
      assert.ok(card.svg.includes(phrase), `${card.name} must retain full content: ${phrase}`);
    }
    const violations = checkDouyinSvgCompliance(card.svg);
    assert.deepEqual(violations, [], `${card.name} has Douyin OCR violations: ${violations.join(', ')}`);
  }
});

test('buildDouyinLongPosterSvg stitches all 8 sections with single unified header/footer and passes OCR compliance', () => {
  const payload = buildMarketOverview(buildSeedMarketInput());
  const poster = buildDouyinLongPosterSvg(payload);

  assert.ok(poster.startsWith('<?xml version="1.0"'));
  assert.ok(poster.includes('viewBox="0 0 1080 '));
  assert.ok(!poster.includes('NaN'));
  assert.equal(poster.split(HEADER_COPYRIGHT).length - 1, 1, 'should have exactly one top copyright header');
  assert.equal(poster.split(HEADER_SOURCE).length - 1, 1, 'should have exactly one data source header');
  assert.equal(poster.split(FOOTER_TEXT).length - 1, 1, 'should have exactly one bottom disclaimer footer');
  assert.ok(poster.includes('DOUYIN POSTER · 8 IN 1'));
  assert.ok(poster.includes('综合参考'));
  for (const tag of ['01', '02', '03', '04', '05', '06', '07', '08']) {
    assert.ok(poster.includes(`<!-- Section ${tag} Divider -->`), `missing section ${tag} divider`);
    assert.ok(poster.includes(`<!-- Section ${tag} Body -->`), `missing section ${tag} body`);
  }
  const violations = checkDouyinSvgCompliance(poster);
  assert.deepEqual(violations, [], `long poster has Douyin OCR violations: ${violations.join(', ')}`);
});

