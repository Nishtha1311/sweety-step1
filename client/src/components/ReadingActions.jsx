import { useState } from 'react';
import { api } from '../api.js';
import { SLOT_LABELS, formatDate } from '../lib.js';
import { ConfirmDialog, ReadingDialog } from './Dialogs.jsx';
import { Icon } from './Icons.jsx';
import { StatusBadge } from './States.jsx';
import { useToast } from './Toast.jsx';

// Add / edit / delete flows shared by every page that shows readings.
// `onChange` runs after any successful change so the page can reload its data.
export function useReadingActions(onChange) {
  const toast = useToast();
  const [editor, setEditor] = useState(null); // { reading?, defaults? }
  const [deleting, setDeleting] = useState(null);

  const dialogs = (
    <>
      <ReadingDialog
        open={Boolean(editor)}
        reading={editor?.reading}
        defaults={editor?.defaults}
        onClose={() => setEditor(null)}
        onSaved={() => {
          toast(editor?.reading ? 'Reading updated' : 'Reading added');
          setEditor(null);
          onChange();
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete reading?"
        message={deleting && `This permanently removes the ${SLOT_LABELS[deleting.slot].toLowerCase()} reading of ${deleting.value} mg/dL on ${formatDate(deleting.date)}.`}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          await api(`/readings/${deleting.id}`, { method: 'DELETE' });
          toast('Reading deleted');
          setDeleting(null);
          onChange();
        }}
      />
    </>
  );

  return {
    add: (defaults) => setEditor({ defaults }),
    edit: (reading) => setEditor({ reading }),
    remove: (reading) => setDeleting(reading),
    dialogs,
  };
}

export function ReadingsTable({ readings, actions, showDate = true }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            {showDate && <th scope="col">Date</th>}
            <th scope="col">Time of day</th>
            <th scope="col" className="num">Glucose</th>
            <th scope="col">Status</th>
            {actions && <th scope="col"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody>
          {readings.map((r) => (
            <tr key={r.id}>
              {showDate && <td data-label="Date">{formatDate(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</td>}
              <td data-label="Time of day">{SLOT_LABELS[r.slot]}</td>
              <td data-label="Glucose" className="num"><span><strong>{r.value}</strong> <span className="muted">mg/dL</span></span></td>
              <td data-label="Status"><StatusBadge value={r.value} /></td>
              {actions && (
                <td className="table__actions">
                  <button type="button" className="icon-btn" onClick={() => actions.edit(r)}
                    aria-label={`Edit ${SLOT_LABELS[r.slot]} reading on ${formatDate(r.date)}`} title="Edit">
                    <Icon name="edit" size={18} />
                  </button>
                  <button type="button" className="icon-btn icon-btn--danger" onClick={() => actions.remove(r)}
                    aria-label={`Delete ${SLOT_LABELS[r.slot]} reading on ${formatDate(r.date)}`} title="Delete">
                    <Icon name="trash" size={18} />
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
