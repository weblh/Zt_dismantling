import fs from 'fs';

const p = 'admin-app/src/router/adminRoutes.tsx';
let t = fs.readFileSync(p, 'utf8');

const reps = [
  [
    "{ path: 'basic/payee-info', element: <PayeeInfo />, h5Element: h5BizRemoved('收款信息') },",
    "{ path: 'basic/payee-info', element: <PayeeInfo />, h5Element: <H5PayeeInfoPage /> },",
  ],
  [
    '{ path: \'basic/payee-info/form\', element: <Navigate to="/basic/payee-info" replace />, h5Element: h5BizRemoved(\'收款信息\') },',
    '{ path: \'basic/payee-info/form\', element: <Navigate to="/basic/payee-info" replace />, h5Element: <H5PayeeInfoFormPage /> },',
  ],
  [
    '{ path: \'basic/payee-info/form\', element: <Navigate to="/pricing/basic/payee-info" replace />, h5Element: h5BizRemoved(\'收款信息\') },',
    '{ path: \'basic/payee-info/form\', element: <Navigate to="/pricing/basic/payee-info" replace />, h5Element: <H5PayeeInfoFormPage /> },',
  ],
];

for (const [a, b] of reps) {
  const c = t.split(a).length - 1;
  console.log(c, a.slice(0, 70));
  if (!c) throw new Error('missing: ' + a);
  t = t.split(a).join(b);
}

fs.writeFileSync(p, t);
console.log('ok');
