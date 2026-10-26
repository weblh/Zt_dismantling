import type { ReactNode } from 'react';
import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';

type Props = {
  children: ReactNode;
  /** 主按钮文案，默认「保存」 */
  submitText?: string;
  cancelText?: string;
  submitting?: boolean;
  onSubmit?: () => void;
  onCancel?: () => void;
  /** 只读详情：不显示提交，仅取消/返回 */
  readOnly?: boolean;
  footerExtra?: ReactNode;
};

/** H5 二级表单/详情页：内容滚动 + 底栏固定操作 */
export default function H5FormPage({
  children,
  submitText = '保存',
  cancelText = '取消',
  submitting,
  onSubmit,
  onCancel,
  readOnly,
  footerExtra,
}: Props) {
  const navigate = useNavigate();

  const handleCancel = () => {
    if (onCancel) {
      onCancel();
      return;
    }
    if (window.history.length > 1) navigate(-1);
    else navigate(-1);
  };

  return (
    <div className="h5-page h5-form-page">
      <div className="h5-form-page__body">{children}</div>
      <div className="h5-form-page__footer">
        {footerExtra}
        {!readOnly && onSubmit ? (
          <Button type="primary" block size="large" loading={submitting} onClick={onSubmit}>
            {submitText}
          </Button>
        ) : null}
        <Button block size="large" onClick={handleCancel}>
          {readOnly ? '返回' : cancelText}
        </Button>
      </div>
    </div>
  );
}
