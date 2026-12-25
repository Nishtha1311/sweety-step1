import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api.js';
import { MAX_VALUE, MIN_VALUE, SLOTS, todayISO, validateReading } from '../lib.js';
import { Icon } from './Icons.jsx';

// Native <dialog> as a modal: focus trapping, Escape to close and inert background come for free.
function Modal({ open, onClose, title, children, labelledBy }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() focuses the first focusable element (the Close button); move focus to the intended field.
      dialog.querySelector('[data-autofocus]')?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} className="modal" aria-labelledby={labelledBy} onClose={onClose}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="modal__header">
        <h2 id={labelledBy}>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
      </div>
      {open && children}
    </dialog>
  );
}

export function Field({ label, error, hint, children }) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={`field ${error ? 'field--error' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': describedBy })}
      {error ? <p className="field__error" id={`${id}-error`}>{error}</p>
        : hint && <p className="field__hint" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}

export function FormError({ message }) {
  if (!message) return null;
  return <div className="form-error" role="alert"><Icon name="alert" size={18} />{message}</div>;
}

// Add (no `reading`) or edit (`reading` given) a glucose reading.
// `defaults` can preset date/slot for a new reading, e.g. from the dashboard's "Add" on a slot.
export function ReadingDialog({ open, reading, defaults, onClose, onSaved }) {
  const titleId = useId();
  return (
    <Modal open={open} onClose={onClose} title={reading ? 'Edit reading' : 'Add reading'} labelledBy={titleId}>
      <ReadingForm reading={reading} defaults={defaults} onCancel={onClose} onSaved={onSaved} />
    </Modal>
  );
}

function ReadingForm({ reading, defaults, onCancel, onSaved }) {
  const [form, setForm] = useState({
    date: reading?.date ?? defaults?.date ?? todayISO(),
    slot: reading?.slot ?? defaults?.slot ?? 'fasting',
    value: reading ? String(reading.value) : '',
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  async function handleSubmit(e) {
    e.preventDefault();
    const clientErrors = validateReading(form);
    setErrors(clientErrors);
    setFormError('');
    if (Object.keys(clientErrors).length) return;

    setSaving(true);
    try {
      const body = { date: form.date, slot: form.slot, value: Number(form.value) };
      const data = reading
        ? await api(`/readings/${reading.id}`, { method: 'PUT', body })
        : await api('/readings', { method: 'POST', body });
      onSaved(data.reading);
    } catch (err) {
      setErrors(err.details ?? {});
      setFormError(Object.keys(err.details ?? {}).length ? '' : err.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div className="modal__body">
        <FormError message={formError} />
        <Field label="Date" error={errors.date}>
          {(props) => <input {...props} type="date" className="input" value={form.date} max={todayISO()} onChange={update('date')} required />}
        </Field>
        <Field label="Time of day" error={errors.slot}>
          {(props) => (
            <select {...props} className="input" value={form.slot} onChange={update('slot')}>
              {SLOTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          )}
        </Field>
        <Field label="Glucose (mg/dL)" error={errors.value} hint={`Whole number from ${MIN_VALUE} to ${MAX_VALUE}`}>
          {(props) => (
            <input {...props} type="number" inputMode="numeric" className="input" min={MIN_VALUE} max={MAX_VALUE} step="1"
              placeholder="e.g. 110" value={form.value} onChange={update('value')} required data-autofocus />
          )}
        </Field>
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saving…' : reading ? 'Save changes' : 'Add reading'}
        </button>
      </div>
    </form>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Delete', onConfirm, onClose }) {
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { if (open) { setBusy(false); setError(''); } }, [open]);

  async function handleConfirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={title} labelledBy={titleId}>
      <div className="modal__body">
        <FormError message={error} />
        <p>{message}</p>
      </div>
      <div className="modal__footer">
        <button type="button" className="btn btn--secondary" onClick={onClose} data-autofocus>Cancel</button>
        <button type="button" className="btn btn--danger" onClick={handleConfirm} disabled={busy}>
          {busy ? 'Deleting…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
