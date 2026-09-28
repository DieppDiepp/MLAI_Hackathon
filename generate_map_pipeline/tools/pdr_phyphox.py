"""Dựng quỹ đạo đi bộ từ file export của phyphox (Linear Acceleration, Orientation, Pressure).

Cách dùng: py -3.13 pdr_phyphox.py <thư mục export> [chiều dài bước, mặc định 0.65]
Kết quả: in bảng chặng, điểm dừng, cú gõ, đổi tầng; ghi pdr_track.csv, pdr_events.json, pdr_map.png.
"""
import json, sys, numpy as np, pandas as pd
import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
from scipy.signal import find_peaks, butter, filtfilt

D = sys.argv[1]; L = float(sys.argv[2]) if len(sys.argv) > 2 else 0.65
rd = lambda n: pd.read_csv(f"{D}/{n}.csv").dropna()
t0_abs = pd.read_csv(f"{D}/meta/time.csv").iloc[0, 2]  # giờ hệ thống lúc START (epoch giây)

# Bước chân: đỉnh của độ lớn gia tốc tuyến tính sau lọc thông thấp 3 Hz
la = rd("Linear Acceleration"); t = la.iloc[:, 0].values
mag = np.linalg.norm(la.iloc[:, 1:4].values, axis=1); fs = len(t) / (t[-1] - t[0])
b, a = butter(2, 3 / (fs / 2)); mf = filtfilt(b, a, mag)
pk, _ = find_peaks(mf, height=1.0, distance=int(fs * 0.3)); st = t[pk]

# Cú gõ khớp giờ: gai gia tốc thô rất mạnh, ngắn
tp, _ = find_peaks(mag, height=12, distance=int(fs * 0.15)); taps = t[tp]

# Hướng: trục đỉnh điện thoại chiếu lên mặt phẳng ngang, tính từ quaternion
o = rd("Orientation"); ot = o.iloc[:, 0].values; w, x, y, z = [o[c].values for c in "wxyz"]
hd = np.degrees(np.arctan2(2 * (x * y - w * z), 1 - 2 * (x * x + z * z))) % 360
H = np.degrees(np.interp(st, ot, np.unwrap(np.radians(hd)))) % 360

# Trục hành lang: hướng chủ đạo theo modulo 90 độ, rồi làm tròn mỗi bước về 1 trong 4 trục
m4 = np.radians(H * 4); axis = (np.degrees(np.angle(np.mean(np.exp(1j * m4)))) / 4) % 90
axes = (axis + np.arange(4) * 90) % 360
Hs = axes[np.abs((H[:, None] - axes[None, :] + 180) % 360 - 180).argmin(1)]
E = np.cumsum(L * np.sin(np.radians(Hs))); N = np.cumsum(L * np.cos(np.radians(Hs)))  # mét về đông, về bắc

# Chặng đi thẳng
seg = np.split(np.arange(len(Hs)), np.where(np.diff(Hs) != 0)[0] + 1); seg = [s for s in seg if len(s) >= 4]
legs = []
for s in seg:
    legs.append(dict(t_start=round(st[s[0]], 1), t_end=round(st[s[-1]], 1), compass=int(round(Hs[s[0]])),
                     dir="NESW"[int(((Hs[s[0]] + 45) % 360) // 90)], steps=len(s), m=round(len(s) * L, 1)))

# Điểm dừng: khoảng trống giữa 2 bước lớn hơn 1,2 giây
gap = np.diff(st); stops = [dict(t=round(st[i], 1), dur=round(g, 1), E=round(E[i], 1), N=round(N[i], 1))
                            for i, g in enumerate(gap) if g > 1.2]

# Đổi tầng: áp suất trung bình mỗi 2 giây, báo khi lệch hơn 0,3 hPa so với lúc đầu
p = rd("Pressure"); pt = p.iloc[:, 0].values; pv = pd.Series(p.iloc[:, 1].values).rolling(50, center=True).mean().values
base = np.nanmedian(pv[:100]); floor = [dict(t=round(pt[i], 0), dhpa=round(pv[i] - base, 2))
                                        for i in range(0, len(pt), 50) if abs(pv[i] - base) > 0.3]

print(f"Bắt đầu {pd.Timestamp(t0_abs, unit='s', tz='Asia/Ho_Chi_Minh')}, dài {t[-1]:.0f} s, {len(st)} bước, "
      f"nhịp {len(st)/(st[-1]-st[0]):.2f} bước/s, trục hành lang {axis:.0f}° (+90k)")
print("Chặng:"); [print("  ", l) for l in legs]
print("Điểm dừng:"); [print("  ", s) for s in stops]
print("Cú gõ (s):", np.round(taps[:12], 2).tolist())
print("Áp suất lệch > 0,3 hPa:", floor[:5] if floor else "không, cùng một tầng",
      f"(dao động {np.nanmax(pv)-np.nanmin(pv):.2f} hPa)")
print(f"Điểm cuối cách điểm đầu {np.hypot(E[-1], N[-1]):.1f} m")

pd.DataFrame(dict(t=st, heading=H, heading_snap=Hs, E=E, N=N)).to_csv(f"{D}/pdr_track.csv", index=False)
json.dump(dict(start_epoch=t0_abs, step_m=L, axis_deg=axis, legs=legs, stops=stops, taps=taps.tolist()),
          open(f"{D}/pdr_events.json", "w", encoding="utf8"), ensure_ascii=False, indent=1, default=float)

fig, ax = plt.subplots(figsize=(12, 6))
sc = ax.scatter(E, N, c=st, s=7, cmap="viridis"); plt.colorbar(sc, label="giây")
for s in stops: ax.plot(s["E"], s["N"], "o", mfc="none", mec="r", ms=10); ax.text(s["E"] + .8, s["N"] + .8, f'{s["t"]:.0f}s', fontsize=8, color="r")
for i, s in enumerate(seg):
    mx, my = E[s].mean(), N[s].mean(); ax.text(mx, my, f"{i+1}", fontsize=10, weight="bold", ha="center",
                                               bbox=dict(boxstyle="circle", fc="white", ec="#0F7B5F"))
ax.plot(0, 0, "*", ms=18, color="#D9A21B"); ax.set_aspect("equal"); ax.grid(alpha=.3)
ax.set_title(f"Quỹ đạo bám trục hành lang {axis:.0f}°. Vòng đỏ: điểm dừng. Số: thứ tự chặng.")
ax.set_xlabel("m về hướng đông"); ax.set_ylabel("m về hướng bắc")
plt.tight_layout(); plt.savefig(f"{D}/pdr_map.png", dpi=110)
