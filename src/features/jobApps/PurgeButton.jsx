// "Purge" toolbar button: marks stale Active/Applied applications as Ghosted (logic lives in App.jsx).
export default function PurgeButton({ count, onPurge }) {
  return (
    <button
      className="btn-purge toolbar-add"
      onClick={onPurge}
      disabled={!count}
      title={count
        ? `Mark ${count} application(s) still at Active/Applied after 30+ days as Ghosted`
        : 'Nothing to purge: no Active/Applied applications older than 30 days'}
    >
      Purge{count ? ` (${count})` : ''}
    </button>
  );
}
