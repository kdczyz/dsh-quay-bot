import numpy as np, time, importlib.util
spec=importlib.util.spec_from_file_location("v2","b2026_q3_v2.py"); M=importlib.util.module_from_spec(spec); spec.loader.exec_module(M)
def boot(x,B=2000,rng=None):
    rng=rng or np.random.default_rng(1); x=np.asarray(x,float); x=x[~np.isnan(x)]
    m=[rng.choice(x,len(x),True).mean() for _ in range(B)]
    return float(np.mean(x)),float(np.percentile(m,2.5)),float(np.percentile(m,97.5))
def run(tag,n=150,**kw):
    t0=time.time(); res=[M.trial(20261124+k,**kw) for k in range(n)]
    T=np.array([r['T'] for r in res]); cl=np.array([r['cleared'] for r in res]); kn=np.array([r['known'] for r in res])
    ns=np.array([r['n'] for r in res],float); tps=np.array([r['tps'] for r in res])
    dist=np.array([r['dist'] for r in res]); nm=np.array([r['Nm'] for r in res])
    m,lo,hi=boot(tps)
    print(f"--- {tag} ---")
    print(f"  发现率={kn.sum()/ns.sum()*100:.2f}%  清除率={cl.sum()/ns.sum()*100:.2f}%  全清局={np.mean(cl==ns)*100:.1f}%")
    print(f"  s/源={m:.1f} [{lo:.1f},{hi:.1f}]  T均值={T.mean():.0f}s  路程={dist.mean()/1000:.2f} km  检测/局={nm.mean():.0f} (换频{np.mean([r['Nsw'] for r in res]):.0f})")
    print(f"  失败原因: 格点扫掠次数={np.mean([r['gapsweep'] for r in res]):.1f} 清除失败={np.sum([r['fail'] for r in res])} 弱信息={np.sum([r['weak'] for r in res])} 截断={np.sum([r['trunc'] for r in res])} ({time.time()-t0:.0f}s)")
    return res
#a=run('v2 交错调度 / Q3 全向/nominal/9点', interleave=True)
#b=run('v3 先侦察后NN清除 / Q3 全向/nominal/9点', interleave=False)
#c=run('v3 Q3 对抗(Rc=1000+外圈)', interleave=False, Rc_mode='worst', pos_mode='rim')
#d=run('v3 Q4 定向/nominal/25点环绕集', interleave=False, directional=True, sites=M.SET25)
#e=run('v3 Q4 定向/对抗/25点环绕集', interleave=False, directional=True, Rc_mode='worst', pos_mode='rim', sites=M.SET25)
f=run('v4 识别序=TSP(侦察后一次性2opt) / Q3 全向', interleave=False, order_mode='tsp')
g=run('v4 TSP / Q3 对抗', interleave=False, order_mode='tsp', Rc_mode='worst', pos_mode='rim')
h=run('v4 TSP / Q4 定向/nominal/25点', interleave=False, order_mode='tsp', directional=True, sites=M.SET25)
