import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Field, FormError } from '../components/Dialogs.jsx';
import { Icon } from '../components/Icons.jsx';
import { Brand } from '../components/Layout.jsx';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthLayout({ title, subtitle, children, footer }) {
  useEffect(() => { document.title = `${title} · Sweety`; }, [title]);
  return (
    <div className="auth">
      <section className="auth__panel" aria-hidden="true">
        <Brand />
        <div>
          <h2>Know your numbers, day by day.</h2>
          <p>Log up to four glucose readings a day and see daily, month-to-date and monthly trends at a glance.</p>
          <ul className="auth__points">
            <li><Icon name="check" size={18} /> Four daily slots, from fasting to after dinner</li>
            <li><Icon name="check" size={18} /> Time-in-range and averages computed for you</li>
            <li><Icon name="check" size={18} /> Private to your account</li>
          </ul>
        </div>
        <span className="auth__foot">Sweety · glucose tracker</span>
      </section>
      <main className="auth__main">
        <div className="auth__card">
          <div className="auth__mobile-brand"><Brand /></div>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
          <p className="auth__switch">{footer}</p>
        </div>
      </main>
    </div>
  );
}

// Shared form state: values, per-field errors (client or server) and a top-level error.
function useAuthForm(initial, validate, submit) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const bind = (field) => ({
    value: values[field],
    onChange: (e) => {
      setValues((v) => ({ ...v, [field]: e.target.value }));
      setErrors((errs) => ({ ...errs, [field]: undefined }));
    },
  });

  async function onSubmit(e) {
    e.preventDefault();
    const clientErrors = validate(values);
    setErrors(clientErrors);
    setFormError('');
    if (Object.keys(clientErrors).length) return;
    setSubmitting(true);
    try {
      await submit(values); // on success the GuestOnly route redirects into the app
    } catch (err) {
      setErrors(err.details ?? {});
      setFormError(Object.keys(err.details ?? {}).length ? '' : err.message);
      setSubmitting(false);
    }
  }

  return { bind, errors, formError, submitting, onSubmit };
}

export function Login() {
  const { login } = useAuth();
  const { bind, errors, formError, submitting, onSubmit } = useAuthForm(
    { email: '', password: '' },
    (v) => ({
      ...(!EMAIL_PATTERN.test(v.email.trim()) && { email: 'Enter a valid email address' }),
      ...(!v.password && { password: 'Enter your password' }),
    }),
    (v) => login(v.email.trim(), v.password),
  );

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to see your readings and trends."
      footer={<>New to Sweety? <Link to="/register">Create an account</Link></>}>
      <form onSubmit={onSubmit} noValidate className="auth__form">
        <FormError message={formError} />
        <Field label="Email" error={errors.email}>
          {(p) => <input {...p} {...bind('email')} type="email" className="input" autoComplete="email" autoFocus />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(p) => <input {...p} {...bind('password')} type="password" className="input" autoComplete="current-password" />}
        </Field>
        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
}

export function Register() {
  const { register } = useAuth();
  const { bind, errors, formError, submitting, onSubmit } = useAuthForm(
    { name: '', email: '', password: '', confirm: '' },
    (v) => ({
      ...(!v.name.trim() && { name: 'Enter your name' }),
      ...(!EMAIL_PATTERN.test(v.email.trim()) && { email: 'Enter a valid email address' }),
      ...(v.password.length < 8 && { password: 'Use at least 8 characters' }),
      ...(new TextEncoder().encode(v.password).length > 72 && { password: 'Use 72 characters or fewer' }),
      ...(v.confirm !== v.password && { confirm: 'Passwords do not match' }),
    }),
    (v) => register({ name: v.name.trim(), email: v.email.trim(), password: v.password }),
  );

  return (
    <AuthLayout title="Create your account" subtitle="Start tracking your glucose in under a minute."
      footer={<>Already have an account? <Link to="/login">Sign in</Link></>}>
      <form onSubmit={onSubmit} noValidate className="auth__form">
        <FormError message={formError} />
        <Field label="Full name" error={errors.name}>
          {(p) => <input {...p} {...bind('name')} className="input" autoComplete="name" autoFocus maxLength={100} />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <input {...p} {...bind('email')} type="email" className="input" autoComplete="email" />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters">
          {(p) => <input {...p} {...bind('password')} type="password" className="input" autoComplete="new-password" />}
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          {(p) => <input {...p} {...bind('confirm')} type="password" className="input" autoComplete="new-password" />}
        </Field>
        <button type="submit" className="btn btn--primary btn--block" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
}
