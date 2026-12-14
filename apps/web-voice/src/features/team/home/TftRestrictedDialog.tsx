import { Button, Dialog } from '@care/ui';
import { LockKeyhole } from 'lucide-react';
import type { TftReportingPermissions } from '../report/tft-authorization';
import { isoToDisplayDate } from '../report/tft-datetime';
import { tftActivity, type TftActivityId } from './tft-activities';
// Same card and badge styling as the approved Coming Soon dialog.
import '../time-for-team.css';

/**
 * Shown when someone opens a report they may not send (card, `+` selection,
 * a direct link, or a refused submission). Closes with the button, X, Escape
 * or a tap outside.
 */
export function TftRestrictedDialog({
  activityId,
  permissions,
  open,
  onOpenChange,
}: {
  activityId: TftActivityId | null;
  permissions: TftReportingPermissions | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const permission = activityId && permissions ? permissions[activityId] : null;
  const level = permission && !permission.allowed ? permission.requiredLevel : 'Manager';
  const label = activityId ? tftActivity(activityId).label : 'Kegiatan ini';
  const notStarted = permissions?.notStarted;
  const title = notStarted ? 'Pelaporan belum dimulai' : 'Akses terbatas';
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size="sm"
      className="tft-soon-dialog"
    >
      <div className="tft-card tft-soon tft-v2-restricted">
        <span className="tft-v2-restricted__art" aria-hidden="true">
          <LockKeyhole size={34} strokeWidth={2.25} />
        </span>
        <p className="tft-soon__title" aria-hidden="true">
          {title}
        </p>
        <p className="tft-soon__text">
          {notStarted ? (
            notStarted.startDate ? (
              `Laporan dapat dikirim mulai ${isoToDisplayDate(notStarted.startDate)}.`
            ) : (
              'Laporan dapat dikirim setelah tanggal mulai ditetapkan.'
            )
          ) : (
            <>
              Laporan {label} hanya dapat dikirim oleh {level} atau jabatan di atasnya. Hubungi{' '}
              {level} unit kamu untuk melaporkannya.
            </>
          )}
        </p>
        {permissions?.simulatedRole ? (
          <p className="tft-v2-restricted__note">
            Pratinjau: peran simulasi {permissions.simulatedRole}.
          </p>
        ) : null}
        <Button className="tft-v2-primary" onClick={() => onOpenChange(false)}>
          Mengerti
        </Button>
      </div>
    </Dialog>
  );
}
