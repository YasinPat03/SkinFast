import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sellerReceives } from '../src/lib/market/fees';
import { type Build, type BuildLine, buildHref, contractHref, decodeBuild, encodeBuild } from '../src/lib/tradeup/build-url';
import { buildOptions, evaluateBuild } from '../src/lib/tradeup/builder';
import { evaluateExactContract } from '../src/lib/tradeup/finder';
import { buildLeaderboard } from '../src/lib/tradeup/leaderboard';
import { fixtureCatalog, setQuote } from './helpers/catalog-fixture';

const line = (skinId: string, wear: string, quantity: number, more: Partial<BuildLine> = {}): BuildLine =>
  ({ skinId, wear, quantity, souvenir: false, float: null, ...more });
const normal = (...lines: BuildLine[]): Build => ({ statTrak: false, lines });

test('build links: every contract survives the round trip', () => {
  const build: Build = {
    statTrak: true,
    lines: [
      line('skin-91a429af4a60', 'Field-Tested', 7),
      line('skin-0c2f61ab9d10', 'Minimal Wear', 1, { float: 0.0812 }),
      line('skin-0c2f61ab9d10', 'Factory New', 1, { float: 0 }),
      line('skin-abc', 'Battle-Scarred', 1, { souvenir: true, float: 0.99999 }),
    ],
  };
  const params = new URL(buildHref(build), 'https://example.test').searchParams;
  assert.deepEqual(decodeBuild({ c: params.get('c'), st: params.get('st') }), build);
  assert.equal(encodeBuild(normal()), '');
  assert.equal(buildHref(normal()), '/tradeups/build');
});

test('build links: broken parts are dropped and a contract never exceeds ten', () => {
  assert.deepEqual(decodeBuild({ c: 'nonsense~a.ft.0~a.zz.1~a.ft.3~../x.ft.1' }).lines, [line('skin-a', 'Field-Tested', 3)]);
  const { lines } = decodeBuild({ c: 'a.ft.8~b.ft.8~c.ft.1' });
  assert.deepEqual(lines.map(({ quantity }) => quantity), [8, 2]);
  assert.deepEqual(decodeBuild({}).lines, []);
});

test('builder: agrees with the exact contract calculator', () => {
  const catalog = fixtureCatalog();
  const floats = [0.16, 0.2, 0.25, 0.3, 0.35, 0.16, 0.2, 0.25, 0.3, 0.35];
  const exact = evaluateExactContract(catalog, 'a-out1', 'Field-Tested', false, floats.map((input_float) => ({
    skin_id: 'a-in1', collection_id: 'col-a', market_hash_name: 'P250 | Wide (Field-Tested)', input_float,
  })));
  assert.ok(!('error' in exact));
  const built = evaluateBuild(catalog, normal(...floats.map((float) => line('a-in1', 'Field-Tested', 1, { float }))));

  assert.equal(built.filled, 10);
  assert.equal(built.cost_cents, exact.total_cost_cents);
  assert.equal(built.result!.ev_cents, exact.ev_cents);
  assert.deepEqual(
    built.result!.outcomes.map((outcome) => [outcome.skin_name, outcome.wear, outcome.net_cents]).sort(),
    exact.all_outcomes.map((outcome) => [outcome.skin_name, outcome.expected_wear, outcome.net_cents]).sort(),
  );
});

test('builder: agrees with the leaderboard, also through its links', () => {
  const catalog = fixtureCatalog();
  const entries = buildLeaderboard(catalog).filter((entry) => entry.input.any_float);
  assert.ok(entries.length > 5);
  for (const entry of entries) {
    // The fixture's ids have no "skin-" prefix, which links leave out.
    const params = new URL(contractHref(entry), 'https://example.test').searchParams;
    const { statTrak, lines } = decodeBuild({ c: params.get('c'), st: params.get('st') });
    const built = evaluateBuild(catalog, { statTrak, lines: lines.map((entryLine) => ({ ...entryLine, skinId: entryLine.skinId.slice(5) })) });
    assert.equal(built.filled, entry.num_inputs, entry.id);
    assert.equal(built.cost_cents, entry.total_cost_cents, entry.id);
    assert.equal(built.result!.ev_cents, entry.ev_cents, entry.id);
    assert.equal(built.result!.profit_chance, entry.profit_chance, entry.id);
  }
});

test('builder: an unfinished contract is judged as if filled the same way', () => {
  const catalog = fixtureCatalog();
  const part = evaluateBuild(catalog, normal(line('a-in1', 'Field-Tested', 4), line('b-in1', 'Field-Tested', 1)));
  const full = evaluateBuild(catalog, normal(line('a-in1', 'Field-Tested', 8), line('b-in1', 'Field-Tested', 2)));
  assert.equal(part.filled, 5);
  assert.equal(part.cost_cents * 2, full.cost_cents);
  assert.equal(part.result!.full_cost_cents, full.cost_cents);
  assert.equal(part.result!.ev_cents, full.result!.ev_cents);
});

test('builder: says why a skin was left out', () => {
  const catalog = fixtureCatalog();
  const reasons = (build: Build) => evaluateBuild(catalog, build).problems.join(' ');
  assert.match(reasons(normal(line('a-in1', 'Field-Tested', 1), line('a-out1', 'Field-Tested', 1))), /AK-47 \| Full is Restricted\. Every skin in a contract has to be Mil-Spec Grade/);
  assert.match(reasons(normal(line('gone', 'Field-Tested', 1))), /no longer exists/);
  assert.match(reasons(normal(line('a-in2', 'Field-Tested', 1, { float: 0.7 }))), /can’t have a float of 0\.7/);
  assert.match(reasons(normal(line('k-fade', 'Factory New', 1))), /no longer exists/);
  assert.match(reasons({ statTrak: true, lines: [line('a-in1', 'Field-Tested', 1, { souvenir: true })] }), /Souvenir P250 \| Wide can’t go into a StatTrak contract/);
  // Alpha's Classified skin has a Covert above it, Beta's Restricted skins have nothing.
  assert.match(reasons(normal(line('b-out1', 'Field-Tested', 1))), /Glock-18 \| One can’t go into a contract/);

  const covert = evaluateBuild(catalog, normal(line('a-cov', 'Field-Tested', 7)));
  assert.equal(covert.size, 5);
  assert.equal(covert.filled, 5);
  assert.match(covert.problems.join(' '), /takes 5 skins/);
});

test('builder: a float decides the wear, and lines keep their place', () => {
  const catalog = fixtureCatalog();
  const { inputs } = evaluateBuild(catalog, normal(
    line('gone', 'Field-Tested', 1),
    line('a-in1', 'Field-Tested', 1, { float: 0.05 }),
    line('a-in1', 'Field-Tested', 2),
  ));
  assert.deepEqual(inputs.map((input) => [input.line, input.wear_name, input.price_cents]), [[1, 'Factory New', 500], [2, 'Field-Tested', 100]]);
});

test('builder: lines for the same listing climb one order book', () => {
  const catalog = fixtureCatalog((rows) => {
    rows.variants.find((row) => row.market_hash_name === 'P250 | Wide (Field-Tested)')!.asks = [100, 110, 120, 130, 200];
  });
  const float = 0.2;
  const split = evaluateBuild(catalog, normal(line('a-in1', 'Field-Tested', 2), line('a-in1', 'Field-Tested', 2, { float })));
  assert.deepEqual(split.inputs.map((input) => input.total_cents), [210, 250]);
  assert.equal(split.cost_checked, true);

  const tooMany = evaluateBuild(catalog, normal(line('a-in1', 'Field-Tested', 6)));
  assert.equal(tooMany.cost_complete, false);
  assert.equal(tooMany.inputs[0].total_cents, null);
  assert.equal(tooMany.inputs[0].for_sale, 5);
});

test('builder: float steps cover the whole scale and price the current one', () => {
  const catalog = fixtureCatalog();
  const { result } = evaluateBuild(catalog, normal(line('a-in1', 'Field-Tested', 10, { float: 0.25 })));
  const steps = result!.float_steps;
  assert.equal(steps[0].range[0], 0);
  assert.equal(steps.at(-1)!.range[1], 1);
  for (let i = 1; i < steps.length; i++) assert.equal(steps[i].range[0], steps[i - 1].range[1]);
  const current = steps.filter((step) => step.current);
  assert.equal(current.length, 1);
  assert.ok(current[0].range[0] <= 0.25 && 0.25 <= current[0].range[1]);
  // AK FT at 2900 and M4 FT at 1400, half each, after fees.
  assert.equal(result!.expected_return_cents, Math.round((sellerReceives(2900) + sellerReceives(1400)) / 2));
  assert.equal(current[0].return_cents, result!.expected_return_cents);
});

test('builder: the picker offers only what can go in and is for sale', () => {
  const catalog = fixtureCatalog((rows) => setQuote(rows, 'Nova | Filler (Field-Tested)', null, 9));
  const pick = (statTrak: boolean, rarityId: string | null) =>
    buildOptions(catalog, { statTrak, rarityId, matches: () => true, limit: 50 }).options;

  const names = pick(false, null).map((option) => option.skin_name);
  // Not listed, nothing above it, or not a weapon.
  for (const name of ['MAC-10 | Ghost', 'Glock-18 | One', '★ Karambit | Fade']) assert.ok(!names.includes(name), name);
  const filler = pick(false, 'rarity_rare_weapon').find((option) => option.skin_name === 'Nova | Filler')!;
  assert.deepEqual(filler.versions.map((version) => version.wear), ['Battle-Scarred', 'Well-Worn', 'Minimal Wear', 'Factory New']);
  assert.ok(pick(true, null).every((option) => option.versions.every((version) => !version.is_souvenir)));
  assert.ok(pick(false, 'rarity_ancient_weapon').every((option) => option.rarity_name === 'Covert'));
});
