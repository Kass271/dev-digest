/* CompareRunsLoader — fetches the two selected run details and shows the
   compare modal. Shared by the agent Evals tab and the agent dashboard. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Modal } from "@devdigest/ui";
import { CompareRunsModal } from "../CompareRunsModal";
import { useEvalRunDetail } from "@/lib/hooks/evals";

export function CompareRunsLoader({ ids, onClose }: { ids: [string, string]; onClose: () => void }) {
  const t = useTranslations("eval");
  const a = useEvalRunDetail(ids[0]);
  const b = useEvalRunDetail(ids[1]);

  if (a.data && b.data) return <CompareRunsModal runA={a.data} runB={b.data} onClose={onClose} />;

  const failed = a.isError || b.isError;
  return (
    <Modal width={420} onClose={onClose} footer={<Button onClick={onClose}>{t("compare.close")}</Button>}>
      <p role={failed ? "alert" : "status"} style={{ fontSize: 13 }}>
        {failed ? t("compare.error") : t("compare.loading")}
      </p>
    </Modal>
  );
}
