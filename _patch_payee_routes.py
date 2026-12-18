from pathlib import Path

p = Path(r"d:\porject\Zt_dismantling\admin-app\src\router\adminRoutes.tsx")
t = p.read_text(encoding="utf-8")

replacements = [
    (
        "{ path: 'basic/payee-info', element: <PayeeInfo />, h5Element: h5BizRemoved('收款信息') },",
        "{ path: 'basic/payee-info', element: <PayeeInfo />, h5Element: <H5PayeeInfoPage /> },",
    ),
    (
        "{ path: 'basic/payee-info/form', element: <Navigate to=\"/basic/payee-info\" replace />, h5Element: h5BizRemoved('收款信息') },",
        "{ path: 'basic/payee-info/form', element: <Navigate to=\"/basic/payee-info\" replace />, h5Element: <H5PayeeInfoFormPage /> },",
    ),
    (
        "{ path: 'basic/payee-info/form', element: <Navigate to=\"/pricing/basic/payee-info\" replace />, h5Element: h5BizRemoved('收款信息') },",
        "{ path: 'basic/payee-info/form', element: <Navigate to=\"/pricing/basic/payee-info\" replace />, h5Element: <H5PayeeInfoFormPage /> },",
    ),
]

for old, new in replacements:
    count = t.count(old)
    print(f"{count}: {old[:60]}...")
    if count == 0:
        raise SystemExit(f"not found: {old}")
    t = t.replace(old, new)

p.write_text(t, encoding="utf-8")
print("ok")
