/** Small foreground scheduler: network reconnect is a fresh check, visibility/initial checks obey the existing interval. */
export function bakimPlanlayici(s: {
  uygun: () => boolean;
  zamani: () => boolean;
  unut: () => void;
  bosta: (is: () => void) => unknown;
  guvenli: () => Promise<boolean>;
  basladi: () => void;
  calis: () => Promise<void>;
  hata: (hata: unknown) => void;
}) {
  let sirada = false;
  let calisiyor = false;
  let tekrar = false;
  let gorunurdeTekrar = false;
  const plan = (zorla = false) => {
    zorla ||= gorunurdeTekrar;
    if (!zorla && !s.zamani()) return;
    // Refresh the version badge even when download maintenance must wait for the quiz to close.
    s.unut();
    if (!s.uygun()) { gorunurdeTekrar ||= zorla; return; }
    gorunurdeTekrar = false;
    if (calisiyor) { tekrar ||= zorla; return; }
    if (sirada) return;
    sirada = true;
    s.bosta(() => {
      sirada = false;
      calisiyor = true;
      void (async () => {
        if (!s.uygun() || !(await s.guvenli())) return;
        s.basladi();
        await s.calis();
      })().catch(s.hata).finally(() => {
        calisiyor = false;
        if (tekrar) { tekrar = false; plan(true); }
      });
    });
  };
  return plan;
}
