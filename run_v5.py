import numpy as np, time, importlib.util
spec=importlib.util.spec_from_file_location("v2","b2026_q3_v2.py"); M=importlib.util.module_from_spec(spec); spec.loader.exec_module(M)
exec(open('run_v2.py').read().split("a=run(")[0])
run('v5 Q3 全向/nominal/9点/TSP清（修正：未清除频道继续测）', interleave=False, order_mode='tsp')
run('v5 Q3 全向/对抗', interleave=False, order_mode='tsp', Rc_mode='worst', pos_mode='rim')
run('v5 Q3 全向/nominal/识别序(info)', interleave=False, order_mode='info')
run('v5 Q4 定向/nominal/25点环绕/TSP', interleave=False, order_mode='tsp', directional=True, sites=M.SET25)
run('v5 Q4 定向/对抗/25点环绕/TSP', interleave=False, order_mode='tsp', directional=True, Rc_mode='worst', pos_mode='rim', sites=M.SET25)
run('v5 Q4 定向/nominal/9点(对照)', interleave=False, order_mode='tsp', directional=True)
