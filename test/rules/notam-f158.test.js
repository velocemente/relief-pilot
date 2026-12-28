'use strict';
// SYNTHETIC ONLY. Exercise the complete evaluator, including both header readers.
const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../../rules/notam-rules-next/notam-rules-v1.15.0');

function evaluate(raw, role, gps) {
  return rules.evalNotams([].concat(raw), role, 690, null, '2034-05-11', 420, undefined, gps);
}
const rows = (out, key) => out.rwyGroups.get(key)?.items || [];
const labels = (out, key) => rows(out, key).map(x => x.label);
const runways = out => [...out.rwyGroups.keys()].filter(k => k.startsWith('RWY-')).map(k => k.slice(4)).sort();
const notice = (body, fk, id = 'Z9876/34') => fk
  ? 'QZZQ ' + id + ' 2034-May-10 02:00 - 2034-May-15 09:00\nCREATED:2034-May-09 01:00 FL: SFC - UNL\n' + body
  : '- QZZQ ' + id + ' 10MAY0200-15MAY0900\n' + body;

test('F158 metadata and standalone contract', () => {
  assert.equal(rules.RULESET_VERSION, '1.15.0');
  assert.equal(rules.validateSchema().valid, true);
});

for (const role of ['ORIG', 'DEST']) for (const fk of [false, true]) {
  const check = (name, f) => test('F158 ' + role + (fk ? ' FK ' : ' NB ') + name, f);
  const run = (s, gps) => evaluate(notice(s, fk), role, gps);
  check('P1 P4 multiple procedures per notice and runway', () => {
    const body = 'IAP ILS OR LOC RWY 4L, AMDT 7. RNAV (GPS) Z RWY 04L, AMDT 9.\nRNP Y RWY 22R, AMDT 3. PROC NA.';
    const out = run(body);
    assert.deepEqual(runways(out), ['04L','22R']);
    assert.deepEqual(labels(out,'RWY-04L'), ['ILS OR LOC RWY 04L PROC CHANGE','RNAV (GPS) Z RWY 04L PROC CHANGE']);
    assert.deepEqual(labels(out,'RWY-22R'), ['RNP Y RWY 22R PROC CHANGE']);
    assert.equal(out.issues.length, 1);
    assert.equal(out.rwyGroups.get('RWY-04L').count, 1);
    for (const g of out.rwyGroups.values()) for (const row of g.items) {
      assert.equal(row.notamRaw, notice(body, fk));
      assert.equal(row.notamKey, out.issues[0].notamKey);
    }
    assert.deepEqual(runways(run('IAP ILS RWY 04L, LOC RWY 22R, RNAV RWY 13, GLS RWY 31 AMDT 1')), ['04L','13','22R','31']);
  });
  check('P1 P5 minima and lighting, no place or missed-approach leakage', () => {
    for (const s of ['MINIMA RAISED FOR RWYS 6L AND 6R', 'ILS RWY 06L, LOC RWY 06R DA INCREASED',
                     'RWY 6L AND RWY 6R PAPI U/S', 'MALSR OUT OF SERVICE RWYS 06L, 06R',
                     'RWY 06L, 06R EDGE LIGHTS OUT OF SERVICE','REIL RWY 06L/06R OUT OF SVC']) {
      assert.deepEqual(runways(run(s)), ['06L','06R'], s);
    }
    assert.deepEqual(runways(run('ILS RWY 18 AMDT 1. MISSED APPROACH TURN TOWARD RWY 21.')), ['18']);
    assert.deepEqual(runways(run('DA RAISED ILS RWY 18 DUE TO CRANE SOUTH OF RWY 21')), ['18']);
    assert.deepEqual(runways(run('WORK SOUTH OF RWY 07. MARKER POSTS ONLY')), []);
    assert.deepEqual(runways(run('PAPI RWY 14 U/S. RWY 32 PAPI IN SERVICE.')), ['14']);
  });
  check('P2 takeoff rates, alternatives, list, X-Q1', () => {
    let out = run('TAKEOFF MINIMUMS: RWY 4L, 4R MINIMUM CLIMB OF 321 FT PER NM. RWY 8: 487FT/NM.');
    assert.deepEqual(runways(out), ['04L','04R','08']);
    for (const k of ['04L','04R']) assert.deepEqual(labels(out,'RWY-'+k), ['TKOF MIN RWY '+k+' 321FT/NM']);
    assert.deepEqual(labels(out,'RWY-08'), ['TKOF MIN RWY 08 487FT/NM']);
    out = run('TAKEOFF MINIMUMS. RWY 08 OBSTACLE NOTE ONLY. RWY 26 MINIMUM CLIMB OF 432FT PER NM OR 512 FT PER NM.');
    assert.deepEqual(labels(out,'RWY-08'), ['TKOF MIN RWY 08 — OBSTACLE NOTE']);
    assert.deepEqual(labels(out,'RWY-26'), ['TKOF MIN RWY 26 432FT/NM OR 512FT/NM']);
    assert.doesNotMatch(labels(run('TAKEOFF MINIMUMS RWY 08 STANDARD. RWY 26 344 FT PER NM'),'RWY-08').join(), /344/);
    assert.deepEqual(runways(run('TAKEOFF MINIMUMS RWY 08 310 FT PER NM. TAKEOFF OBSTACLE NOTES: RWY 26 TREES.')), ['08','26']);
  });
  for (const type of ['VOR','VORTAC','VOR/DME','DME','TACAN','NDB']) {
    check('P3 ' + type + ' outage, reason and negative', () => {
      for (const action of ['U/S','OUT OF SERVICE','OUT OF SVC']) {
        const text = 'ZQX '+type+' '+action;
        const out = run('IAP ILS RWY 05, LOC RWY 23 AMDT 3. DUE TO '+text);
        assert.deepEqual(runways(out), ['05','23']);
        assert.deepEqual(labels(out,'GENERAL'), ['ZQX '+type+' U/S']);
        assert.equal(out.issues.length, 1);
        assert.deepEqual(labels(run(text),'GENERAL'), ['ZQX '+type+' U/S']);
        assert.deepEqual(labels(run(type+' ZQX '+action),'GENERAL'), ['ZQX '+type+' U/S']);
      }
      assert.equal(labels(run('ZQX '+type+' IN SERVICE. PAPI RWY 25 U/S'),'GENERAL').length, 0);
    });
  }
  check('P3 multiple aids, no false outage from procedure name', () => {
    const out = run('IAP VOR/DME RWY 22 AMDT 1. ZQX NDB U/S. QXW VOR OUT OF SERVICE.');
    assert.deepEqual(labels(out,'GENERAL'), ['QXW VOR U/S','ZQX NDB U/S']);
    assert.deepEqual(runways(out), ['22']);
    assert.deepEqual(labels(run('VOR RWY 22 APCH U/S'),'GENERAL'), []);
  });
  check('P4 P9 distinct IDs, duplicates, unreadable dates and safe text', () => {
    const body = 'ILS RWY 14 AND RWY 32 AMDT 2 <b>';
    const a = notice(body,fk), b = notice(body,fk,'Z9877/34');
    const out = evaluate([a,a,b],role);
    assert.equal(out.issues.length,2);
    assert.equal(new Set(out.issues.map(x => x.notamKey)).size,2);
    for (const k of ['RWY-14','RWY-32']) {
      assert.equal(out.rwyGroups.get(k).count,2);
      assert.deepEqual(rows(out,k).map(x => x.notamRaw), [a,b]);
      assert.ok(rows(out,k).every(x => !x.text.includes('<b>')));
    }
    const uncertain = evaluate('- QZZQ Z9876/34 INVALID\n'+body,role);
    assert.ok(uncertain.issues[0].dateUnreadable);
    for (const g of uncertain.rwyGroups.values()) assert.ok(g.items.every(x=>x.rowLabel.startsWith(rules.DATE_UNREADABLE_FLAG)));
    assert.equal(run('UNCLASSIFIED MESSAGE').issues.length,1);
  });
  for (const action of ['CLSD','CLOSED']) {
    check('P6 '+action+' pairs, all, X-Q2 and real runway with taxiway', () => {
      for (const s of ['ALL RWYS','ALL RUNWAYS','RWY ALL','RWYS ALL']) {
        const out = run(s+' '+action+' EXC RESCUE');
        assert.equal(out.worst,'red');
        assert.deepEqual(labels(out,'GENERAL'), ['ALL RWYS CLSD — EXC, CHECK NOTAM']);
      }
      for (const join of [' AND ', ', ', ' AND RWY ', ', RWY ']) {
        for (const suffix of ['', ' EXC EMERG', ' EXCEPT RESCUE']) {
          const out = run('RWY 02/20'+join+'03L/21R '+action+suffix);
          assert.deepEqual(runways(out),['02','03L','20','21R']);
          for (const k of runways(out)) {
            assert.equal(out.rwyGroups.get('RWY-'+k).worst,'red');
            assert.deepEqual(labels(out,'RWY-'+k), ['RWY '+k+' CLSD'+(suffix?' — EXC, CHECK NOTAM':'')]);
          }
        }
      }
      for (const s of ['RWY 02/20 CLSD','RWY 03L CLSD AT TWY Z','RWY 04 BTN TWY Z AND TWY J '+action,'TWY Z CLSD. RWY 14 '+action]) {
        assert.equal(run(s).worst,'red',s);
      }
      assert.deepEqual(runways(run('RWY 14 OPEN. RWY 32 '+action)), ['32']);
      assert.deepEqual(runways(run('RWY 14 LIGHTS '+action)),[]);
    });
    check('P5 P7 '+action+' taxiway endpoints and braking', () => {
      for (const s of ['TWY Z BTN RWY 02 AND RWY 20','TAXIWAY Z BETWEEN RUNWAY 02 AND RUNWAY 20','TWY Z BTN TWY J AND END OF RWY 20','TWY Z UP TO THE END OF RWY 20','TWY Z']) {
        const out = run(s+' '+action);
        assert.equal(out.worst,'yellow',s);
        assert.deepEqual(runways(out),[]);
        assert.equal(out.rwyGroups.get('TAXIWAYS').worst,'yellow');
      }
      assert.equal(run('TWY J BRAKING ACTION POOR').worst,'red');
      assert.equal(run('TWY J FICON ICE').worst,'red');
      assert.deepEqual(labels(run('TWY J OPEN'),'TAXIWAYS'),[]);
    });
  }
  check('P8 filed, absent, unknown and unrelated conditions', () => {
    for (const cond of ['NA EXCEPT WITH SUITABLE RNAV WITH GPS','NA EXC FOR ACFT EQUIPPED WITH SUITABLE RNAV SYSTEM WITH GPS','NA EXCEPT WITH RNAV (GPS)']) {
      for (const gps of [true,false,undefined,null]) {
        const out = run('IAP ILS RWY 03, LOC RWY 21 AMDT 2. PROC '+cond+'. ZQX VORTAC U/S',gps);
        const suffix = gps===false ? 'NA, GPS NOT FILED' : 'RNAV WITH GPS REQUIRED';
        assert.equal(out.worst,gps===false?'red':'yellow');
        assert.deepEqual(labels(out,'RWY-03'), ['ILS RWY 03 — '+suffix]);
        assert.deepEqual(labels(out,'RWY-21'), ['LOC RWY 21 — '+suffix]);
        assert.deepEqual(labels(out,'GENERAL'), ['ZQX VORTAC U/S']);
      }
    }
    for (const s of ['ILS RWY 03 NA EXCEPT DAY','RNAV (GPS) RWY 03 AMDT 3','ILS RWY 03 AMDT 1. GPS DDG']) {
      assert.doesNotMatch(run(s,false).issues[0].label||'', /GPS NOT FILED|GPS REQUIRED/);
    }
    assert.equal(run('RWY 03 CLSD. ILS RWY 21 NA EXCEPT WITH RNAV (GPS)',true).worst,'red');
  });
}
for (const role of ['ALT','ETP','CFS']) test('F158 P7 taxiway status '+role, () => {
  assert.equal(evaluate('TWY Z BTN RWY 11 AND RWY 29 CLSD',role).worst,'yellow');
  assert.equal(evaluate('RWY 11 CLSD AT TWY Z',role).worst,'red');
});

for (const role of ['ORIG','DEST']) {
  test('F158 P1 P3 P8 independent actions and aid reasons '+role, () => {
    const reason = evaluate('IAP ILS RWY 03 AND RNAV RWY 21 AMDT 6. QZX VOR OUT OF SERVICE', role);
    assert.deepEqual(labels(reason,'RWY-03'), ['ILS RWY 03 PROC CHANGE']);
    assert.deepEqual(labels(reason,'RWY-21'), ['RNAV RWY 21 PROC CHANGE']);
    assert.deepEqual(labels(reason,'GENERAL'), ['QZX VOR U/S']);
    const mixed = evaluate('LOC RWY 11 NA EXCEPT WITH SUITABLE RNAV WITH GPS. ILS RWY 22 U/S',role,true);
    assert.equal(mixed.worst,'red');
    assert.deepEqual(labels(mixed,'RWY-11'), ['LOC RWY 11 — RNAV WITH GPS REQUIRED']);
    assert.deepEqual(labels(mixed,'RWY-22'), ['ILS RWY 22 U/S']);
    assert.equal(mixed.issues.length,1);
    const light = evaluate('RWY 14 PAPI U/S AND RWY 32 REIL OUT OF SERVICE',role);
    assert.deepEqual(labels(light,'RWY-14'),['PAPI/VASI U/S RWY 14']);
    assert.deepEqual(labels(light,'RWY-32'),['REIL U/S RWY 32']);
    assert.deepEqual(labels(evaluate('ILS AND RNAV RWY 14 AMDT 1',role),'RWY-14'),
      ['ILS RWY 14 PROC CHANGE','RNAV RWY 14 PROC CHANGE']);
    assert.deepEqual(labels(evaluate('VOR/DME RWY 21 OUT OF SERVICE',role),'GENERAL'),[]);
    assert.deepEqual(labels(evaluate('DME ZQX 113.50 MHZ OUT OF SERVICE',role),'GENERAL'),['ZQX DME U/S']);
    assert.deepEqual(labels(evaluate('RWY 14 BTN TWY Y AND TWY X CLSD',role),'TAXIWAYS'),[]);
    assert.deepEqual(labels(evaluate('TAKEOFF MINIMUMS RWY 14 380 FT PER NM THEN 266 FT PER NM',role),'RWY-14'),
      ['TKOF MIN RWY 14 380FT/NM THEN 266FT/NM']);
  });
}
