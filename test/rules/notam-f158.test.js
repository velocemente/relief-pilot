'use strict';
// SYNTHETIC ONLY. Exercise the complete evaluator, including both header readers.
const test = require('node:test');
const assert = require('node:assert/strict');
const rules = require('../../rules/notam-rules/notam-rules-v1.15.0');   // F-158 PR 2: built in (was notam-rules-next)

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

// SYNTHETIC regression cases for the first independent review.
for (const role of ['ORIG', 'DEST']) {
  const run = text => evaluate(text, role);
  const procedures = out => out.issues.flatMap(i => i.rows).filter(r =>
    /PROC CHANGE|APCH TYPE CHG|MINIMA RAISED|CAT II\/III N\/A|GPS REQUIRED/.test(r.label || ''));
  test('F158 X-F2 local evidence required '+role, () => {
    for (const text of [
      'RWY 16 APCH PROCEDURES UNCHANGED.',
      'RWY 16 INSTRUMENT APCH PROC NO CHANGE.',
      'ILS RWY 16 NO CHANGE. DEPARTURE AMDT 4.',
      'SID ZETA2 AMDT 3. DEPARTURE RWY 16 ONLY.',
      'RWY 16 DEPARTURE CLIMB GRADIENT CHANGED, APCH LIGHTS IN SERVICE.',
      'RWY 16 APCH END SAFETY AREA WORK IN PROGRESS.',
      'BIRDS IN APPROACH AREA RWY 16. MARKINGS CHANGED.',
      'RWY 16 APCH THR COORDINATES REVISED.',
      'ILS RWY 16 IN SERVICE. ZQX VOR OUT OF SERVICE.',
      'RWY 16 APPROACH LIGHTS OUT OF SERVICE.',
    ]) {
      const out = run(text);
      assert.deepEqual(procedures(out), [],text);
      assert.equal(out.issues[0].notamRaw,text);
    }
    assert.ok(procedures(run('ILS RWY 16 APPROACH RESTRICTED TO DAY ONLY')).length);
    assert.ok(procedures(run('IAP RNAV RWY 16 AMDT 4.')).length);
    assert.deepEqual(labels(run('ILS RWY 16 UNAVAILABLE'),'RWY-16'),['ILS RWY 16 U/S']);
  });
  test('F158 X-F2 independent clauses and retained actions '+role, () => {
    for (const text of [
      'ILS RWY 16 UNCHANGED. RNAV RWY 34 AMDT 2.',
      'RNAV RWY 34 AMDT 2. ILS RWY 16 NO CHANGE.',
      'RWY 16 APCH END MARKINGS CHANGED. RNAV RWY 34 AMDT 2.',
      'SID ZETA2 AMDT 4 RWY 16. RNAV RWY 34 MINIMA RAISED.',
    ]) assert.deepEqual(procedures(run(text)).map(r=>r.rwy),['34'],text);
    const out = run('RWY 16 APCH UNCHANGED. RWY 34 PAPI OUT OF SERVICE. ZQX VOR U/S.');
    assert.deepEqual(procedures(out),[]);
    assert.deepEqual(labels(out,'RWY-34'),['PAPI/VASI U/S RWY 34']);
    assert.deepEqual(labels(out,'GENERAL'),['ZQX VOR U/S']);
    assert.deepEqual(labels(run('RWY 16 APCH UNCHANGED. TWY Z CLSD'),'TAXIWAYS'),['TWY Z CLSD']);
  });
  test('F158 X-F3 closure subjects and segment boundaries '+role, () => {
    for (const text of ['ALL TAXIWAYS CLOSED','ALL TWYS CLSD','TWY ALL CLSD']) {
      assert.deepEqual(labels(run(text),'TAXIWAYS'),['TWY ALL CLSD']);
    }
    for (const text of [
      'TWY J, Q AND Z CLSD', 'TAXIWAYS J, Q, AND Z CLOSED',
      'TWY J, TWY Q AND TWY Z CLSD',
      'FLW TWY CLSD: 1. TWY J BTN TWY A AND TWY B. 2. TWY Q AND Z.',
      'TWY J (BTN A AND B), Q, Z CLSD',
    ]) {
      const out=run(text);
      assert.deepEqual(labels(out,'TAXIWAYS'),['TWY J,Q,Z CLSD'],text);
      assert.equal(out.worst,'yellow');
    }
    for(const text of ['STAND 45 AT TWY J CLSD','APRON NEAR TWY J CLOSED','TWY, STANDS AND APRON CLSD',
                       'APRON BTN TWY J AND TWY Z CLSD','TWY Z LIGHTS CLSD']) {
      assert.deepEqual(labels(run(text),'TAXIWAYS'),[],text);
      assert.equal(run(text).issues[0].notamRaw,text);
    }
    assert.deepEqual(labels(run('STAND 45 CLSD. TWY Z CLOSED'),'TAXIWAYS'),['TWY Z CLSD']);
    assert.deepEqual(labels(run('TWY Z BTN TWY A AND TWY Q CLSD'),'TAXIWAYS'),['TWY Z CLSD']);
    const unknown = 'FLW TWY CLSD: SEE DIAGRAM.';
    const original = require('../../test/oracle/notam-rules-v1.14.0');
    assert.deepEqual(labels(run(unknown),'TAXIWAYS'),labels(original.evalNotams([unknown],role,null,null,'2034-05-11'),'TAXIWAYS'));
  });
}

test('F158 X-F4 candidate files contain no airport examples or notice numbers', () => {
  const fs=require('node:fs'), path=require('node:path');
  // F-158 PR 2: the candidate's files moved to rules/notam-rules beside the earlier versions' documents.
  const dir=path.resolve(__dirname,'../../rules/notam-rules');
  const files=['notam-rules-v1.15.0.js','SPEC-NOTAM-Ruleset-UPD-20261228-v1.15.0.md','RPT-NOTAM-RevisionLedger-UPD-20261228-v1.7.md'];
  assert.deepEqual(files.filter(f=>!fs.existsSync(path.join(dir,f))),[],'the candidate files are there');
  const identifier = /\b[A-Z]\d{1,5}\/\d{2}\b|\b(?:AT|FROM|TO) [A-Z]{4}(?= (?:RWY|NOTAM)\b)/;
  assert.ok(identifier.test('AT QZZQ RWY 15'));
  assert.ok(identifier.test('Z9876/34'));
  assert.ok(!identifier.test('RWY nn CLSD'));
  for (const f of files) {
    const lines=fs.readFileSync(path.join(dir,f),'utf8').split('\n');
    assert.ok(!lines.some(s=>identifier.test(s)), 'remove identifiers from '+f);
  }
});

for (const role of ['ORIG','DEST']) {
  test('F158 X-F2 and X-F3 retain previously grouped sources '+role, () => {
    const prior = require('../../test/oracle/notam-rules-v1.14.0');
    for (const text of ['ILS RWY 26 APCH PROC UNCHANGED.', 'APRON NORTH OF TWY Z CLSD']) {
      const before = prior.evalNotams([text], role, 690, null, '2034-05-11', 420);
      assert.equal(before.rwyGroups.size, 1);
      const out = evaluate(text, role);
      assert.deepEqual([...out.rwyGroups.keys()], ['GENERAL']);
      assert.equal(rows(out,'GENERAL')[0].notamRaw, text);
      assert.equal(rows(out,'GENERAL')[0].label, null);
    }
  });
  test('F158 X-F2 shared directives and distinct actions '+role, () => {
    const changed = evaluate('IAP ILS RWY 16, ORIG... RNAV RWY 34, ORIG... PROC NA.',role);
    assert.deepEqual(runways(changed), ['16','34']);
    const mixed = evaluate('RWY 16 APCH UNCHANGED. RWY 34 PAPI OUT OF SERVICE. ZQX VOR U/S.',role);
    assert.deepEqual(runways(mixed), ['34']);
    assert.deepEqual(labels(mixed,'GENERAL'), ['ZQX VOR U/S']);
    const takeoff = evaluate('ILS RWY 16 AMDT 3. TAKEOFF MINIMUMS RWY 34 412 FT PER NM.',role);
    assert.deepEqual(labels(takeoff,'RWY-16'), ['ILS RWY 16 PROC CHANGE']);
    assert.deepEqual(labels(takeoff,'RWY-34'), ['TKOF MIN RWY 34 412FT/NM']);
    const restricted = evaluate('ILS RWY 16 RESTRICTED. RNAV RWY 34 UNCHANGED.',role);
    assert.deepEqual(runways(restricted), ['16']);
  });
  test('F158 X-F3 subject versus boundary in either order '+role, () => {
    for (const text of ['TWY Z WEST OF STAND 4 CLSD','TWY Z BTN STAND 3 AND STAND 5 CLSD',
                       'RAMP EAST PORTION OF TAXIWAY Z FROM J TO Q CLOSED','TWY Z AND STAND 8 CLSD']) {
      assert.deepEqual(labels(evaluate(text,role),'TAXIWAYS'), ['TWY Z CLSD'],text);
    }
    for (const text of ['APRON BTN TWY Z AND TWY J CLSD','STAND 8 NEAR TWY Z CLSD','NOT ALL TWYS CLSD']) {
      assert.deepEqual(labels(evaluate(text,role),'TAXIWAYS'), [],text);
    }
    const list = 'TWY Q BTN TWY X AND TWY V, TWY Z BTN TWY T AND TWY Y CLSD';
    assert.deepEqual(labels(evaluate(list,role),'TAXIWAYS'), ['TWY Q,Z CLSD']);
    assert.deepEqual(labels(evaluate('TWY ALFA AND BRAVO CLSD',role),'TAXIWAYS'), ['TWY ALFA,BRAVO CLSD']);
  });
}

for (const role of ['ORIG','DEST']) {
  test('F158 X-F2 mixed gradient tables and conditional approach data '+role, () => {
    const changed = evaluate('GRADIENT CHANGES. TKOF RWY 08 4.5 PERCENT. RWY 26 APCH GRADIENT 3.2 PERCENT.', role);
    assert.deepEqual(labels(changed,'RWY-26'), ['APCH RWY 26 PROC CHANGE']);
    assert.deepEqual(labels(changed,'RWY-08'), []);
    const chart = evaluate('DEP AND APCH CHART GLS RWY 25 S-A GLS (4.6 PERCENT) 645 (370-1).', role);
    assert.deepEqual(labels(chart,'RWY-25'), ['GLS RWY 25 PROC CHANGE']);
    const restriction = evaluate('RWY 25 ADD CAUTION NOTE: FINAL APCH TRACK VALID ONLY WHEN LOC AVAILABLE.',role);
    assert.deepEqual(labels(restriction,'RWY-25'), ['APCH RWY 25 PROC CHANGE']);
    for (const text of ['DEP AND APCH CHART SID RWY 25 GRADIENT 4 PERCENT.',
                        'APCH RWY 25 OBSTACLE HEIGHT CHANGED.',
                        'APCH RWY 25 MARKINGS REVISED.',
                        'RWY 25 FINAL APCH TRACK UNCHANGED.']) {
      assert.deepEqual(runways(evaluate(text,role)), [],text);
    }
    const pair = evaluate('ILS RWY 08 UNCHANGED AND RNAV RWY 26 AMDT 9.',role);
    assert.deepEqual(runways(pair),['26']);
  });
}

// Invented reproductions of the second review. Compare lines, including
// distinct procedures sharing one runway and the severity of each line.
for (const role of ['ORIG','DEST']) {
  const run = text => evaluate(text,role);
  const lines = out => out.issues.flatMap(i => i.rows).filter(r => r.rwy);
  test('F158 X-F5 1a nighttime directive across titles '+role, () => {
    const titles = ['ILS RWY 07','RNAV Z RWY 25','RNP Y RWY 25'];
    for (const sep of ['. ', ', ', '\n']) {
      for (const text of [titles.join(sep)+sep+'PROCEDURE NA AT NIGHT.',
                          'PROCEDURE NA AT NIGHT.'+sep+titles.join(sep)]) {
        assert.deepEqual(lines(run(text)).map(r=>r.label),titles.map(t=>t+' PROC CHANGE'),text);
      }
    }
  });
  test('F158 X-F5 1b raised minimum after title '+role, () => {
    for (const sep of ['. ', '\n', ' ']) {
      const out = run('RNAV Y RWY 17'+sep+'MDA RAISED TO 980 FT.');
      assert.equal(lines(out).length,1);
      assert.match(lines(out)[0].label,/RNAV Y.*RWY 17/);
    }
  });
  test('F158 X-F5 shared suspension and clearance increase '+role, () => {
    const radar = ['LNAV RWY 09','LNAV/VNAV RWY 09','SRA RWY 27'];
    for (const text of ['APPROACHES SUSPENDED. '+radar.join('. '), radar.join(', ')+' SUSPENDED.']) {
      const result = lines(run(text));
      assert.deepEqual(result.map(r=>r.label),radar.map(t=>t+' U/S'));
      assert.ok(result.every(r=>r.level==='red'));
    }
    const titles=['ILS OR LOC RWY 31','RNP Z RWY 31','RNP Y RWY 31','GLS RWY 31'];
    const changed=lines(run('OCA RAISED. '+titles.join('.\n')));
    assert.equal(changed.length,4);
    for (const title of titles) assert.ok(changed.some(r=>r.label.startsWith(title.split(' RWY')[0]) && r.rwy==='31'),title);
    const cat=lines(run('OCA RAISED RWY 15. CAT A 810, B 850, C 890. CAT D UNCHANGED.'));
    assert.deepEqual(cat.map(r=>r.rwy),['15']);
  });
  test('F158 X-F2 exclusions apply to the affected subject '+role, () => {
    for(const s of ['ILS RWY 03 PROCEDURE UNCHANGED.', 'SID RNAV RWY 03 AMDT 8.',
                    'WORK NEAR ILS RWY 03.', 'RWY 03 APCH END WORKS.','RWY 03 APCH END OBSTACLE.',
                    'RWY 03 APCH MARKINGS CHANGED.', 'RWY 03 DEP GRADIENT AMENDED.']) {
      assert.deepEqual(lines(run(s+' RNP RWY 21. PROCEDURE NA AT NIGHT.')).map(r=>r.rwy),['21'],s);
    }
    assert.deepEqual(lines(run('ILS RWY 21 AMDT 5. MISSED APPROACH TURN TOWARD RNAV RWY 03.')).map(r=>r.rwy),['21']);
  });
  test('F158 X-F3 compound subjects on either side of AND '+role, () => {
    for(const text of ['TWY J WEST OF NORTH APRON AND TWY Q EAST OF HANGAR CLSD.',
                       'TWY J BTN TWY M AND TWY S AND TWY Q NORTH OF TWY V CLOSED.',
                       'TWY J EAST OF TWY M AND TWY Q BTN TWY T AND TWY Y CLSD.']) {
      assert.deepEqual(labels(run(text),'TAXIWAYS'),['TWY J,Q CLSD'],text);
      assert.equal(run(text).worst,'yellow');
    }
  });
}

for (const role of ['ORIG','DEST']) test('F158 X-F5 list and category boundaries '+role, () => {
  const run = s => evaluate(s,role);
  assert.deepEqual(runways(run('ILS RWY 13, LOC RWY 31. PROCEDURES UNCHANGED.')),[]);
  assert.deepEqual(runways(run('ILS RWY 13. APPROACH UNAFFECTED.')),[]);
  assert.deepEqual(runways(run('RWY 17. APPROACH MINIMUMS RAISED.')),['17']);
  assert.deepEqual(runways(run('ILS RWY 12 CAT A UNCHANGED. CAT B MDA RAISED.')),['12']);
  const mixed = run('RNAV RWY 18 AMDT 4. ILS RWY 16 SUSPENDED.');
  assert.deepEqual(labels(mixed,'RWY-18'),['RNAV RWY 18 PROC CHANGE']);
  assert.deepEqual(labels(mixed,'RWY-16'),['ILS RWY 16 U/S']);
});

test('F158 X-F6 measurement project date change gives no minima line', () => {
  const out = evaluate('PAVEMENT MEASUREMENT PROJECT. START DATE CHANGE TO NEXT MONDAY.', 'DEST');
  assert.equal(out.issues.length, 1);
  assert.ok(!out.issues[0].rows.some(row => /MINIMA RAISED/.test(row.label)));
});

test('F158 X-F6 standalone MEA change retains its minima line', () => {
  const out = evaluate('MEA CHANGED TO 5000FT', 'DEST');
  assert.deepEqual(labels(out, 'GENERAL'), ['MINIMA RAISED']);
});
