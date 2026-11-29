import numpy as np
from b2026_q2_fix import region_D, RA, DELTA, RMAX
rng=np.random.default_rng(20261124); S=3000
r=RMAX*np.sqrt(rng.uniform(0,1,S)); a=rng.uniform(0,2*np.pi,S)
G=np.stack([r*np.cos(a),r*np.sin(a)],1)
e1=rng.uniform(-1,1,S)*DELTA; e2=rng.uniform(-1,1,S)*DELTA
th1=np.arctan2(G[:,1],G[:,0])+e1
s2=1200.0*np.stack([np.cos(th1-np.deg2rad(30)),np.sin(th1-np.deg2rad(30))],1)
v=G-s2; th2=np.arctan2(v[:,1],v[:,0])+e2
D,bad=region_D(G,s2,th1,th2,RMAX)
print("退化样本(候选点<3):",int(bad.sum()),"/",S)
D=D[~bad]
print("D: 中位 %.1f 均值 %.1f 95分位 %.1f 最大 %.1f"%(np.median(D),D.mean(),np.percentile(D,95),D.max()))
rho1=np.linalg.norm(G,axis=1)[~bad]; rho2=np.linalg.norm(v,axis=1)[~bad]
gam=np.arccos(np.clip((rho1**2+rho2**2-1200.0**2)/(2*rho1*rho2),-1,1))
print("γ 中位 %.1f° 5分位 %.1f°"%(np.degrees(np.median(gam)),np.degrees(np.percentile(gam,5))))
b1=2*RMAX*np.tan(DELTA)/np.sin(gam)
print("解析界 中位 %.1f m；D/界 中位 %.3f 95分位 %.3f 最大 %.3f"%(np.median(b1),np.median(D/b1),np.percentile(D/b1,95),np.max(D/b1)))
b2=2*RA*np.sin(DELTA)
print("更硬的界 2*RA*sinδ = %.2f m；实测超过它的比例 %.1f%%"%(b2,np.mean(D>b2)*100))
