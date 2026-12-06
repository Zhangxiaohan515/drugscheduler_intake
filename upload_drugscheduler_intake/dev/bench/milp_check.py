"""Exact benchmark for the page's scheduling heuristic (standard practice: solve the same
instances to proven optimality with a MILP and report optimality gaps and run times).

  python3 milp_check.py <browser_runner output.json> <out_prefix> [--solver gurobi|highs] [--time-limit 60]

Same problem as the page: binary x[u,s] (item u at time s), y[s] (time s used),
 maximise  gain − loss − c·(Σy − 1) − 1e3·excess − 1e5·must-follow breaks
 gain  = Σ_{helpful pairs} b⁺·[together] + Σ_items γ·[time suits the item]
 loss  = Σ_{clashing pairs} b⁻·[together or closer than the gap]
 excess = max(0, Σy − B)
which is the page's lexicographic order (must-follow, excess, then −net) because net is far below 1e3.
Output: <prefix>_rows.csv (one row per stack × B) and <prefix>_summary.md.
"""
import json, sys, time, argparse, math, csv
import numpy as np

CTX_TAG = {'with_meal': 'meal', 'empty_stomach': 'fasting', 'bedtime': 'bedtime'}
BIG_E, BIG_H = 1e3, 1e5

def minutes(t):
    h, m = str(t).split(':')[:2]; return int(h) * 60 + int(m)

def close(si, sj, gap_h):
    if si['id'] == sj['id']: return True
    if not gap_h: return False
    d = abs(minutes(si['time']) - minutes(sj['time'])); d = min(d, 1440 - d)
    return d < gap_h * 60

def evaluate(inst, assign, B):
    """Python copy of jEvaluate (checked against the page's own numbers below)."""
    W, S = inst['W'], {s['id']: s for s in inst['sessions']}
    U = inst['units']; slots_of = {}
    for u in U: slots_of.setdefault(u['key'], []).append(assign[u['uid']])
    gain = loss = 0.0; hard = 0
    for p in inst['pairs']:
        sa, sb = slots_of[p['a']], slots_of[p['b']]
        if p['sign'] == '+':
            if any(x == y for x in sa for y in sb): gain += p['weight']
        else:
            bad = any(close(S[x], S[y], p['gap']) for x in sa for y in sb)
            if bad:
                if p['hard']: hard += 1
                else: loss += p['weight']
    for u in U:
        if u['ctx'] and CTX_TAG[u['ctx']] in S[assign[u['uid']]]['context']: gain += W['context']
    for u in U:
        al = inst['allowed'].get(u['key'])
        if al and assign[u['uid']] not in al: hard += 1
    F = len({assign[u['uid']] for u in U if u['kind'] != 'anchor'})
    return dict(net=gain - loss - W['friction'] * max(0, F - 1), gain=gain, loss=loss, friction=F, hard=hard, excess=max(0, F - B))

def build(inst, B):
    U, S, P, W = inst['units'], inst['sessions'], inst['pairs'], inst['W']
    keys = [u['key'] for u in U]
    assert len(set(keys)) == len(keys), 'one unit per item expected in this benchmark'
    nS = len(S); col = {}; names = []; lb = []; ub = []; integ = []; c = []
    def var(name, lo, hi, isint, cost):
        col[name] = len(names); names.append(name); lb.append(lo); ub.append(hi); integ.append(1 if isint else 0); c.append(cost)
    for u in U:
        al = inst['allowed'].get(u['key'])
        for s in S:
            fixed_here = (u['fixed'] or u['kind'] == 'anchor')
            hi = 1.0
            if al and s['id'] not in al: hi = 0.0
            lo = 1.0 if fixed_here and s['id'] == u['sid'] else 0.0
            if fixed_here and s['id'] != u['sid']: hi = 0.0
            ctx_gain = W['context'] if (u['ctx'] and CTX_TAG[u['ctx']] in s['context']) else 0.0
            var(('x', u['key'], s['id']), lo, hi, True, -ctx_gain)
    for s in S: var(('y', s['id']), 0, 1, True, W['friction'])
    var(('E',), 0, nS, False, BIG_E)
    rows = []; rhs_lo = []; rhs_hi = []
    def con(coefs, lo, hi): rows.append(coefs); rhs_lo.append(lo); rhs_hi.append(hi)
    for u in U: con({col[('x', u['key'], s['id'])]: 1 for s in S}, 1, 1)
    for u in U:
        if u['kind'] == 'anchor': continue
        for s in S: con({col[('x', u['key'], s['id'])]: 1, col[('y', s['id'])]: -1}, -np.inf, 0)
    con({**{col[('y', s['id'])]: 1 for s in S}, col[('E',)]: -1}, -np.inf, B)
    for i, p in enumerate(P):
        if p['sign'] == '+':
            for s in S:
                var(('w', i, s['id']), 0, 1, False, -p['weight'])
                for k in (p['a'], p['b']): con({col[('w', i, s['id'])]: 1, col[('x', k, s['id'])]: -1}, -np.inf, 0)
        else:
            var(('v', i), 0, 1, False, BIG_H if p['hard'] else p['weight'])
            for si in S:
                for sj in S:
                    if close(si, sj, p['gap']):
                        con({col[('x', p['a'], si['id'])]: 1, col[('x', p['b'], sj['id'])]: 1, col[('v', i)]: -1}, -np.inf, 1)
    A = np.zeros((len(rows), len(names)))
    for r, co in enumerate(rows):
        for j, v in co.items(): A[r, j] += v
    const = -W['friction']   # −c·(Σy − 1): the +c is a constant
    return dict(names=names, col=col, c=np.array(c), A=A, lo=np.array(rhs_lo), hi=np.array(rhs_hi),
                lb=np.array(lb), ub=np.array(ub), integ=np.array(integ), const=const)

def solve(M, solver, tl):
    t = time.perf_counter()
    if solver == 'gurobi':
        import gurobipy as gp
        m = gp.Model(); m.Params.OutputFlag = 0; m.Params.TimeLimit = tl; m.Params.MIPGap = 0; m.Params.Threads = 1
        vt = np.where(M['integ'] == 1, 'B', 'C')
        x = m.addMVar(len(M['names']), lb=M['lb'], ub=M['ub'], vtype=vt)
        fin_hi = np.isfinite(M['hi']); fin_lo = np.isfinite(M['lo'])
        eq = fin_lo & fin_hi & (M['lo'] == M['hi'])
        if eq.any(): m.addMConstr(M['A'][eq], x, '=', M['hi'][eq])
        le = fin_hi & ~eq
        if le.any(): m.addMConstr(M['A'][le], x, '<', M['hi'][le])
        m.setObjective(M['c'] @ x); m.optimize()
        status = {2: 'optimal', 9: 'time_limit'}.get(m.Status, str(m.Status))
        return x.X, status, time.perf_counter() - t, m.MIPGap if m.IsMIP else 0.0
    from scipy.optimize import milp, LinearConstraint, Bounds
    r = milp(M['c'], constraints=LinearConstraint(M['A'], M['lo'], M['hi']), integrality=M['integ'],
             bounds=Bounds(M['lb'], M['ub']), options={'time_limit': tl, 'mip_rel_gap': 0})
    status = 'optimal' if r.status == 0 else ('time_limit' if r.status == 1 else str(r.status))
    return r.x, status, time.perf_counter() - t, getattr(r, 'mip_gap', 0.0) or 0.0

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('inp'); ap.add_argument('prefix')
    ap.add_argument('--solver', default='gurobi', choices=['gurobi', 'highs']); ap.add_argument('--time-limit', type=float, default=60)
    ap.add_argument('--limit', type=int, default=0)
    a = ap.parse_args()
    data = json.load(open(a.inp))
    if a.limit: data = data[:a.limit]
    out = []; mism = 0
    for rec in data:
        inst, B = rec['instance'], rec['B']
        # check the Python evaluator against the page's own numbers
        for side in ('browser', 'heuristic'):
            ev = evaluate(inst, rec[side]['assign'], B)
            if abs(ev['net'] - rec[side]['net']) > 1e-6 or ev['hard'] != rec[side]['hard']: mism += 1
        M = build(inst, B)
        xs, status, secs, mipgap = solve(M, a.solver, a.time_limit)
        assign = {}
        for u in inst['units']:
            j = max((s['id'] for s in inst['sessions']), key=lambda sid: xs[M['col'][('x', u['key'], sid)]])
            assign[u['uid']] = j
        opt = evaluate(inst, assign, B)
        row = dict(user_id=rec['user_id'], B=B, n_products=rec['n_products'], n_pairs=len(inst['pairs']), exhaustive=rec['exhaustive'],
                   milp_status=status, milp_s=round(secs, 4), opt_net=round(opt['net'], 6), opt_hard=opt['hard'], opt_excess=opt['excess'], opt_F=opt['friction'])
        for side in ('browser', 'heuristic'):
            h = rec[side]
            worse_lex = (h['hard'], h['excess']) > (opt['hard'], opt['excess'])
            better_lex = (h['hard'], h['excess']) < (opt['hard'], opt['excess'])
            g = opt['net'] - h['net'] if not (worse_lex or better_lex) else float('nan')
            row.update({f'{side}_net': h['net'], f'{side}_ms': h['ms'], f'{side}_F': h['friction'],
                        f'{side}_worse_on_rules_or_B': worse_lex, f'{side}_gap_abs': round(g, 6) if g == g else '',
                        f'{side}_gap_rel': round(g / max(abs(opt['net']), 1e-9), 6) if g == g else '',
                        f'{side}_optimal': (not worse_lex) and (g == g) and g <= 1e-6})
        out.append(row)
    with open(a.prefix + '_rows.csv', 'w', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(out[0].keys())); w.writeheader(); w.writerows(out)
    write_summary(out, a, mism)

def write_summary(out, a, mism):
    def q(v, p):
        v = sorted(v); return v[min(len(v) - 1, int(p * (len(v) - 1) + 0.5))] if v else float('nan')
    bins = [('1–3', 1, 3), ('4–6', 4, 6), ('7–9', 7, 9), ('10+', 10, 999)]
    L = [f'# Heuristic vs exact MILP ({a.solver}, time limit {a.time_limit:g} s)', '',
         f'Instances: {len(out)} (stack × B). MILP status: ' + ', '.join(f'{k} {sum(1 for r in out if r["milp_status"] == k)}' for k in sorted({r["milp_status"] for r in out})) + '.',
         f'Evaluator check (Python copy vs the page): {mism} mismatches.', '']
    for side, title in (('browser', 'What the page does (exhaustive when small, multi-start otherwise)'), ('heuristic', 'Multi-start heuristic forced on every instance')):
        L += [f'## {title}', '', '| products | B | n | optimal | worse on rules/B | mean rel. gap | p95 rel. gap | max rel. gap | median ms | p95 ms | MILP median s |', '|---|---|---|---|---|---|---|---|---|---|---|']
        for lab, lo, hi in bins:
            for B in sorted({r['B'] for r in out}):
                R = [r for r in out if lo <= r['n_products'] <= hi and r['B'] == B]
                if not R: continue
                g = [r[f'{side}_gap_rel'] for r in R if r[f'{side}_gap_rel'] != '']
                L.append(f"| {lab} | {B} | {len(R)} | {100 * sum(r[f'{side}_optimal'] for r in R) / len(R):.1f}% | {sum(r[f'{side}_worse_on_rules_or_B'] for r in R)} | "
                         f"{(sum(g) / len(g) if g else 0) * 100:.2f}% | {q(g, .95) * 100:.2f}% | {max(g) * 100 if g else 0:.2f}% | {q([r[f'{side}_ms'] for r in R], .5):.1f} | {q([r[f'{side}_ms'] for r in R], .95):.1f} | {q([r['milp_s'] for r in R], .5):.3f} |")
        L.append('')
    L += ['Relative gap = (optimal net − heuristic net) / |optimal net|, computed when both have the same must-follow breaks and the same excess over B.',
          '"Optimal" = gap ≤ 1e-6. Times: heuristic in Node on one core; MILP wall time with one thread.']
    open(a.prefix + '_summary.md', 'w').write('\n'.join(L) + '\n')
    print('\n'.join(L))

if __name__ == '__main__':
    main()
