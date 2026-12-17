import math
def wilson(k,n,z=1.96):
    p=k/n; d=1+z*z/n; c=p+z*z/(2*n); a=z*math.sqrt(p*(1-p)/n+z*z/(4*n*n))
    return (c-a)/d,(c+a)/d
def fisher(a,b,c,d):
    n=a+b+c+d; r1=a+b; c1=a+c
    def pr(x): return math.comb(r1,x)*math.comb(n-r1,c1-x)/math.comb(n,c1)
    p0=pr(a); return sum(pr(x) for x in range(max(0,c1-(n-r1)),min(r1,c1)+1) if pr(x)<=p0*(1+1e-9))
for name,k,n in [("BK recall",138,150),("plain recall",138,150),("BK FPR",4,150),("plain FPR",18,150),("BK acc",284,300),("plain acc",270,300)]:
    lo,hi=wilson(k,n); print(f"{name}: {k}/{n} = {100*k/n:.1f}% (95% CI {100*lo:.1f}-{100*hi:.1f})")
print("Fisher FPR 4/150 vs 18/150 p=%.4f"%fisher(4,146,18,132))
print("Fisher acc 284/300 vs 270/300 p=%.4f"%fisher(284,16,270,30))
