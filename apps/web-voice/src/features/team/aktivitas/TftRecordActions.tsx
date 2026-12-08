import { Alert, Button, Dialog, Popover } from '@care/ui';
import { Check, Copy, Lock, MoreHorizontal, Pencil, Share2, Trash2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTftGo } from '../home/TftLayout';
import { tftActivity } from '../home/tft-activities';
import { TftAccessError, recordAccess, type TftAccess } from '../report/tft-records';
import { useTftReportService } from '../report/tft-report-service';
import type { TftFeedItem } from '../report/tft-report-types';
import { useTftViewer } from '../report/tft-viewer';
import { TFT_PATHS } from '../tft-routes';

/**
 * What the current person may do with an Aktivitas item. Only the owner gets
 * Edit and Hapus (Admin works from TFT Administration); everyone who can see
 * a report may share it. Demo items without an owner are share-only.
 */
export function useItemActions(item: TftFeedItem) {
  const viewer = useTftViewer();
  const owner = Boolean(viewer && item.kind && item.ownerId && item.ownerId === viewer.id);
  const subject = {
    ownerId: item.ownerId ?? null,
    submittedAt: item.submittedAt,
    kind: item.kind ?? 'report',
    assessment: item.exception?.assessment ?? null,
  };
  const asOwner = viewer && { ...viewer, admin: false };
  const now = new Date();
  return {
    owner,
    exception: item.kind === 'exception',
    edit: owner ? recordAccess('edit', subject, asOwner, now) : null,
    remove: owner ? recordAccess('delete', subject, asOwner, now) : null,
    share: item.kind !== 'exception',
  };
}

/** The activity link: an authenticated CARE address, never a public page. */
export const activityLink = (id: string) => `${window.location.origin}${TFT_PATHS.activity(id)}`;

async function copyText(text: string, field: HTMLInputElement | null) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers or a denied permission: fall back to the selected field.
    field?.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }
}

/** "Bagikan Aktivitas": link, Salin Link, copy confirmation and the access note. */
export function TftShareDialog({
  item,
  open,
  onOpenChange,
}: {
  item: TftFeedItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null);
  const link = activityLink(item.id);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setCopied(null);
        onOpenChange(next);
      }}
      title="Bagikan Aktivitas"
      description={`${tftActivity(item.activityId).label}, ${item.unitName}`}
      size="sm"
      mobileSheet
    >
      <div className="tft-v2-share">
        <label className="care-field__label" htmlFor="tft-share-link">
          Link aktivitas
        </label>
        <div className="tft-v2-share__row">
          <input
            ref={field}
            id="tft-share-link"
            className="tft-v2-share__link"
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
          />
          <Button
            type="button"
            onClick={() =>
              void copyText(link, field.current).then((ok) => setCopied(ok ? 'ok' : 'failed'))
            }
          >
            {copied === 'ok' ? <Check size={16} /> : <Copy size={16} />}
            Salin Link
          </Button>
        </div>
        <p className="tft-v2-share__status" role="status">
          {copied === 'ok'
            ? 'Link berhasil disalin.'
            : copied === 'failed'
              ? 'Link belum tersalin. Salin manual dari kolom di atas.'
              : ''}
        </p>
        <p className="tft-v2-share__note">
          <Lock size={16} aria-hidden="true" />
          Hanya pengguna CARE yang berwenang dapat membuka link ini.
        </p>
      </div>
    </Dialog>
  );
}

/** "Hapus Laporan?" confirmation; the service checks the rules again. */
export function TftDeleteDialog({
  item,
  open,
  onOpenChange,
  onDeleted,
}: {
  item: TftFeedItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) {
  const service = useTftReportService();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exception = item.kind === 'exception';
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setError(null);
        onOpenChange(next);
      }}
      title={exception ? 'Hapus Keterangan?' : 'Hapus Laporan?'}
      description={
        exception
          ? 'Keterangan ini akan dihapus dan tidak lagi ditinjau Admin.'
          : 'Laporan ini akan dihapus dari Aktivitas dan dapat memengaruhi Completion Rate unit terkait.'
      }
      size="sm"
    >
      {error ? (
        <Alert tone="danger" title="Belum terhapus">
          {error}
        </Alert>
      ) : null}
      <div className="dialog-actions">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Batal
        </Button>
        <Button
          variant="danger"
          loading={busy}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            service.deleteRecord(item.id).then(
              () => {
                setBusy(false);
                onOpenChange(false);
                onDeleted();
              },
              (failure: unknown) => {
                setBusy(false);
                setError(
                  failure instanceof TftAccessError
                    ? failure.message
                    : 'Periksa koneksi, lalu coba lagi.',
                );
              },
            );
          }}
        >
          {exception ? 'Hapus Keterangan' : 'Hapus Laporan'}
        </Button>
      </div>
    </Dialog>
  );
}

type MenuEntry = {
  id: string;
  label: string;
  icon: ReactNode;
  access: TftAccess;
  danger?: boolean;
  onSelect: () => void;
};

/**
 * The ellipsis menu on feed cards and the detail. An action the window no
 * longer allows stays listed, unavailable, with the reason beneath it.
 */
export function TftRecordMenu({
  item,
  onDeleted,
}: {
  item: TftFeedItem;
  /** After a deletion; the caller refreshes or leaves the page. */
  onDeleted: () => void;
}) {
  const actions = useItemActions(item);
  const go = useTftGo();
  const [open, setOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const label = tftActivity(item.activityId).label;
  const noun = actions.exception ? 'Keterangan' : 'Laporan';

  const entries: MenuEntry[] = [];
  if (actions.edit)
    entries.push({
      id: 'edit',
      label: `Edit ${noun}`,
      icon: <Pencil size={18} />,
      access: actions.edit,
      onSelect: () =>
        go(actions.exception ? TFT_PATHS.editException(item.id) : TFT_PATHS.edit(item.id)),
    });
  if (actions.share)
    entries.push({
      id: 'share',
      label: 'Bagikan Aktivitas',
      icon: <Share2 size={18} />,
      access: { allowed: true },
      onSelect: () => setSharing(true),
    });
  if (actions.remove)
    entries.push({
      id: 'delete',
      label: `Hapus ${noun}`,
      icon: <Trash2 size={18} />,
      access: actions.remove,
      danger: true,
      onSelect: () => setDeleting(true),
    });
  if (!entries.length) return null;

  return (
    <>
      <Popover
        open={open}
        onOpenChange={setOpen}
        label={`Tindakan ${label}`}
        trigger={
          <button
            type="button"
            className="tft-v2-more"
            aria-label={`Tindakan untuk ${label}, ${item.unitName}`}
          >
            <MoreHorizontal size={22} aria-hidden="true" />
          </button>
        }
      >
        <div className="care-menu tft-v2-menu" role="menu" aria-label={`Tindakan ${label}`}>
          {entries.map((entry) => {
            const reason = entry.access.allowed ? null : entry.access.reason;
            return (
              <button
                type="button"
                role="menuitem"
                key={entry.id}
                aria-disabled={reason ? true : undefined}
                aria-describedby={reason ? `tft-menu-${entry.id}-${item.id}` : undefined}
                data-danger={entry.danger || undefined}
                onClick={() => {
                  if (reason) return;
                  setOpen(false);
                  entry.onSelect();
                }}
              >
                {entry.icon}
                <span className="tft-v2-menu__text">
                  {entry.label}
                  {reason ? <small id={`tft-menu-${entry.id}-${item.id}`}>{reason}</small> : null}
                </span>
              </button>
            );
          })}
        </div>
      </Popover>
      {actions.share ? (
        <TftShareDialog item={item} open={sharing} onOpenChange={setSharing} />
      ) : null}
      {actions.remove ? (
        <TftDeleteDialog
          item={item}
          open={deleting}
          onOpenChange={setDeleting}
          onDeleted={onDeleted}
        />
      ) : null}
    </>
  );
}
