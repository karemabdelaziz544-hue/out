"use client";

/**
 * Company Page Client Coordinator
 *
 * Keeps CompanyStatusBanner, CompanyExpiryWarningStrip, CompanyForm,
 * CompanyDocumentsSection, and the Dashboard Header expiry badge strictly in
 * sync immediately after any save, upload, replace, or delete — zero reload needed.
 */

import { useState } from "react";
import {
  buildHeaderExpiryAlertFromAlerts,
  getCompanyExpiryAlerts,
  type CustomerDocumentExpiryInput,
} from "@/lib/company/expiry";
import { dispatchCompanyExpiryAlert } from "@/lib/company/expiry-sync";
import { CompanyStatusBanner } from "./company-status-banner";
import { CompanyExpiryWarningStrip } from "./company-expiry-warning-strip";
import { CompanyForm } from "./company-form";
import { CompanyDocumentsSection } from "./company-documents-section";
import type { Company, CompanyDocument, CompanyDocumentType } from "@/types";

interface CompanyPageClientProps {
  initialCompany: Company | null;
  initialDocumentsMap: Record<CompanyDocumentType, CompanyDocument | null>;
  totalCount: number;
  todayCairoIso: string;
  customerDocuments?: readonly CustomerDocumentExpiryInput[];
}

export function CompanyPageClient({
  initialCompany,
  initialDocumentsMap,
  totalCount,
  todayCairoIso,
  customerDocuments = [],
}: CompanyPageClientProps) {
  const [prevCompanyProp, setPrevCompanyProp] = useState<Company | null>(initialCompany);
  const [company, setCompany] = useState<Company | null>(initialCompany);
  const [prevDocsProp, setPrevDocsProp] =
    useState<Record<CompanyDocumentType, CompanyDocument | null>>(initialDocumentsMap);
  const [documentsMap, setDocumentsMap] = useState<
    Record<CompanyDocumentType, CompanyDocument | null>
  >(initialDocumentsMap);

  if (initialCompany !== prevCompanyProp) {
    setPrevCompanyProp(initialCompany);
    setCompany(initialCompany);
  }

  if (initialDocumentsMap !== prevDocsProp) {
    setPrevDocsProp(initialDocumentsMap);
    setDocumentsMap(initialDocumentsMap);
  }

  const uploadedDocs = Object.values(documentsMap).filter(
    (d): d is CompanyDocument => d !== null,
  );

  const syncHeaderAlert = (
    nextCompany: Company | null,
    nextDocs: readonly CompanyDocument[],
  ) => {
    const nextAlerts = getCompanyExpiryAlerts(
      nextCompany,
      nextDocs,
      todayCairoIso,
      customerDocuments,
    );
    dispatchCompanyExpiryAlert(
      buildHeaderExpiryAlertFromAlerts(nextAlerts, "/company"),
    );
  };

  const handleCompanySaved = (savedCompany: Company) => {
    setCompany(savedCompany);
    syncHeaderAlert(savedCompany, uploadedDocs);
  };

  const handleDocumentSaved = (savedDoc: CompanyDocument) => {
    const nextMap: Record<CompanyDocumentType, CompanyDocument | null> = {
      ...documentsMap,
      [savedDoc.document_type]: savedDoc,
    };
    setDocumentsMap(nextMap);
    const nextDocs = Object.values(nextMap).filter(
      (d): d is CompanyDocument => d !== null,
    );
    syncHeaderAlert(company, nextDocs);
  };

  const handleDocumentDeleted = (deletedType: CompanyDocumentType) => {
    const nextMap: Record<CompanyDocumentType, CompanyDocument | null> = {
      ...documentsMap,
      [deletedType]: null,
    };
    setDocumentsMap(nextMap);
    const nextDocs = Object.values(nextMap).filter(
      (d): d is CompanyDocument => d !== null,
    );
    syncHeaderAlert(company, nextDocs);
  };

  return (
    <>
      <CompanyStatusBanner company={company} />

      <CompanyExpiryWarningStrip
        company={company}
        companyDocuments={uploadedDocs}
        customerDocuments={customerDocuments}
        todayIso={todayCairoIso}
      />

      <CompanyForm
        initialCompany={company}
        onCompanySaved={handleCompanySaved}
      />

      <CompanyDocumentsSection
        documentsMap={documentsMap}
        completedCount={uploadedDocs.length}
        totalCount={totalCount}
        onDocumentSaved={handleDocumentSaved}
        onDocumentDeleted={handleDocumentDeleted}
      />
    </>
  );
}
