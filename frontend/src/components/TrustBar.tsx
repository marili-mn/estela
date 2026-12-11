"use client";

import { useI18n } from "@/lib/i18n";

import { CheckIcon, LockIcon, PassIcon } from "./Icons";

/** The three promises Estela makes, said the same way everywhere they appear. */
export function TrustBar() {
  const { t } = useI18n();
  return (
    <ul className="trust">
      <li>
        <LockIcon size={18} />
        <span>
          <b>{t("trust.keys")}</b> {t("trust.keysB")}
        </span>
      </li>
      <li>
        <CheckIcon size={18} />
        <span>
          <b>{t("trust.sources")}</b> {t("trust.sourcesB")}
        </span>
      </li>
      <li>
        <PassIcon size={18} />
        <span>
          <b>{t("trust.check")}</b> {t("trust.checkB")}
        </span>
      </li>
    </ul>
  );
}
