import { useEffect, useRef, useState } from 'react';
import { Button, Divider, Form, Input, Tabs, message } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  dingtalkFreeLogin,
  dingtalkQrCallback,
  getDingtalkQrConfig,
  login,
  type DingtalkOrgItem,
} from '@/api/auth';
import IcpBeianLink from '@/components/IcpBeianLink';
import { currentAppBrandName, isBargainApp } from '@/config/apps';
import { isDingTalkEnv, requestDingTalkAuthCode } from '@/utils/dingtalk';
import { getToken, setAuth } from '@/utils/authStorage';

function persistLogin(token: string, user: unknown) {
  setAuth(token, user);
}

function collectCorpIds(orgs: DingtalkOrgItem[] | undefined, preferred?: string | null): string[] {
  const ordered: string[] = [];
  const push = (id?: string | null) => {
    const v = (id || '').trim();
    if (v && !ordered.includes(v)) ordered.push(v);
  };
  push(preferred);
  if (orgs?.length) {
    const primary = orgs.find((o) => o.primary);
    push(primary?.corpId);
    for (const o of orgs) push(o.corpId);
  }
  push(import.meta.env.VITE_DINGTALK_CORP_ID as string | undefined);
  push('dingcb1f88f31ec617c6f5bf40eda33b7ba0');
  return ordered;
}

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [qrLoading, setQrLoading] = useState(false);
  const [freeLoading, setFreeLoading] = useState(false);
  const [authUrl, setAuthUrl] = useState('');
  const orgsRef = useRef<DingtalkOrgItem[]>([]);
  const navigate = useNavigate();
  const [params] = useSearchParams();

  useEffect(() => {
    if (getToken()) {
      navigate('/app', { replace: true });
      return;
    }
    const code = params.get('code');
    const state = params.get('state');
    if (code) {
      void handleOauthCallback(code, state || '');
      return;
    }
    void loadQr().then(() => {
      if (isDingTalkEnv()) {
        void tryFreeLogin();
      }
    });
  }, [navigate, params]);

  const loadQr = async () => {
    try {
      setQrLoading(true);
      const res = await getDingtalkQrConfig();
      setAuthUrl(res.data.authUrl);
      orgsRef.current = res.data.orgs || [];
    } catch {
      // ignore
    } finally {
      setQrLoading(false);
    }
  };

  const handleOauthCallback = async (code: string, state: string) => {
    try {
      setQrLoading(true);
      const res = await dingtalkQrCallback({ code, state });
      persistLogin(res.data.token, res.data.user);
      message.success('钉钉登录成功');
      navigate('/app', { replace: true });
    } catch {
      // handled
    } finally {
      setQrLoading(false);
    }
  };

  const tryFreeLogin = async () => {
    try {
      setFreeLoading(true);
      const preferred = params.get('corpId');
      const corpIds = collectCorpIds(orgsRef.current, preferred);
      let lastError: unknown;
      for (const corpId of corpIds) {
        try {
          const authCode = await requestDingTalkAuthCode(corpId);
          const res = await dingtalkFreeLogin({ authCode, corpId });
          persistLogin(res.data.token, res.data.user);
          message.success('钉钉免登成功');
          navigate('/app', { replace: true });
          return;
        } catch (e) {
          lastError = e;
          console.warn('钉钉免登尝试失败', corpId, e);
        }
      }
      if (lastError) {
        console.warn('钉钉免登未完成', lastError);
      }
    } finally {
      setFreeLoading(false);
    }
  };

  const onFinish = async (values: { username: string; password: string }) => {
    try {
      setLoading(true);
      const res = await login(values);
      persistLogin(res.data.token, res.data.user);
      message.success('登录成功');
      navigate('/app');
    } catch {
      // error handled by interceptor
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <img className="login-logo" src="/brand-logo.png" alt="华成攒碳" />
          <h1>{currentAppBrandName()}</h1>
          <p style={{ color: '#999', marginTop: 8 }}>
            {isBargainApp() ? '议价系统 · 钉钉账号登录' : '自建平台 · 钉钉账号登录'}
          </p>
        </div>
        <Tabs
          items={[
            {
              key: 'dingtalk',
              label: '钉钉登录',
              children: (
                <div style={{ textAlign: 'center', padding: '8px 0 16px' }}>
                  <Button
                    type="primary"
                    size="large"
                    block
                    loading={qrLoading}
                    disabled={!authUrl}
                    onClick={() => {
                      if (authUrl) window.location.href = authUrl;
                    }}
                  >
                    钉钉扫码 / 授权登录
                  </Button>
                  <Divider plain>或</Divider>
                  <Button block loading={freeLoading} onClick={() => void tryFreeLogin()}>
                    钉钉工作台免登
                  </Button>
                  <p
                    style={{
                      color: '#bbb',
                      fontSize: 12,
                      marginTop: 12,
                      wordBreak: 'break-all',
                      lineHeight: 1.5,
                      textAlign: 'left',
                    }}
                  >
                    钉钉开放平台回调需配置为：
                    {`${window.location.origin}${String(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')}login`}
                  </p>
                </div>
              ),
            },
            {
              key: 'password',
              label: '账号密码',
              children: (
                <Form layout="vertical" onFinish={onFinish} autoComplete="off">
                  <Form.Item
                    label="用户名"
                    name="username"
                    rules={[{ required: true, message: '请输入用户名' }]}
                  >
                    <Input placeholder="请输入用户名" size="large" />
                  </Form.Item>
                  <Form.Item
                    label="密码"
                    name="password"
                    rules={[{ required: true, message: '请输入密码' }]}
                  >
                    <Input.Password placeholder="请输入密码" size="large" />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" htmlType="submit" loading={loading} block size="large">
                      登录
                    </Button>
                  </Form.Item>
                  <p style={{ textAlign: 'center', color: '#bbb', fontSize: 12 }}>
                    默认账号：admin / admin123（运维兜底）
                  </p>
                </Form>
              ),
            },
          ]}
        />
      </div>
      <div className="login-icp">
        <IcpBeianLink />
      </div>
    </div>
  );
}
