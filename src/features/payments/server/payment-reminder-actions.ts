"use server";

import "server-only";

import { format, parseISO } from "date-fns";
import { enUS, pl } from "date-fns/locale";
import { render } from "react-email";

import { prisma } from "@/db/client";
import {
  buildPaymentReminderSubject,
  PaymentReminderEmail,
} from "@/emails/payment-reminder-email";
import { parseRequestCustomerData } from "@/features/estimate-requests/lib/parse-request-json";
import {
  getDaysUntilDue,
  getInstallmentRemainingAmount,
} from "@/features/estimates/lib/payment-installment-status";
import { serializePaymentInstallment } from "@/features/estimates/lib/serialize-payment-installments";
import {
  ESTIMATE_ACTIVITY_ACTIONS,
  logEstimateActivity,
} from "@/features/estimates/server/activity-log";
import { revalidateEstimatePaths } from "@/features/estimates/server/revalidate-estimate-paths";
import { receivableEstimateWhere } from "@/features/payments/server/receivable-estimates";
import { formatCurrency } from "@/i18n/formatters";
import type { Locale } from "@/lib/locale";
import { requireAuth } from "@/server/auth/require-auth";
import {
  buildDevEmailSubject,
  getEmailFromAddress,
  getResend,
  resolveDeliveryEmail,
  resolveReplyToEmail,
} from "@/server/email/resend-client";
import { PermissionError } from "@/server/permissions/errors";
import { requireRole } from "@/server/permissions/require-workspace";

export type PaymentReminderError = "noEmail" | "nothingDue" | "recentlySent" | "failed";

type ReminderResult =
  | { success: true; data: { email: string } }
  | { success: false; error: PaymentReminderError };

/** One reminder per payment within this window, so a double click cannot email the customer twice. */
const REMINDER_COOLDOWN_MS = 20 * 60 * 60 * 1000;

/**
 * Emails the customer a reminder about one unpaid payment of a receivable
 * estimate and notes it in the estimate's history. The address is the one the
 * customer gave in the request, else the one the estimate was last sent to.
 */
export async function sendPaymentReminderAction(input: {
  estimateId: string;
  workspaceId: string;
  workspaceSlug: string;
  locale: Locale;
  installmentId: string;
}): Promise<ReminderResult> {
  try {
    const user = await requireAuth(input.locale);
    await requireRole(user, input.workspaceId, "MEMBER");

    const row = await prisma.paymentInstallment.findFirst({
      where: {
        id: input.installmentId,
        estimateId: input.estimateId,
        estimate: receivableEstimateWhere(input.workspaceId),
      },
      include: {
        estimate: {
          select: {
            id: true,
            title: true,
            currency: true,
            estimateRequest: { select: { requestNumber: true, customerData: true } },
            latestVersion: { select: { lastSentToEmail: true } },
            workspace: {
              select: {
                name: true,
                defaultLocale: true,
                settings: { select: { companyEmail: true } },
              },
            },
          },
        },
      },
    });

    if (!row) {
      return { success: false, error: "failed" };
    }

    const installment = serializePaymentInstallment(row);
    const remaining = getInstallmentRemainingAmount(installment);
    if (remaining <= 0) {
      return { success: false, error: "nothingDue" };
    }

    const { estimate } = row;
    const customer = parseRequestCustomerData(estimate.estimateRequest?.customerData);
    const email = (customer?.email?.trim() || estimate.latestVersion?.lastSentToEmail?.trim()) ?? "";
    if (!email) {
      return { success: false, error: "noEmail" };
    }

    const recentReminders = await prisma.estimateActivityLog.findMany({
      where: {
        estimateId: estimate.id,
        workspaceId: input.workspaceId,
        action: ESTIMATE_ACTIVITY_ACTIONS.payment_reminder_sent,
        occurredAt: { gte: new Date(Date.now() - REMINDER_COOLDOWN_MS) },
      },
      select: { metadata: true },
    });
    const alreadyReminded = recentReminders.some((log) => {
      const metadata = log.metadata as { installmentId?: unknown } | null;
      return metadata?.installmentId === installment.id;
    });
    if (alreadyReminded) {
      return { success: false, error: "recentlySent" };
    }

    const emailLocale = estimate.workspace.defaultLocale === "EN" ? "en" : "pl";
    const currency = estimate.currency === "EUR" ? "EUR" : "PLN";
    const companyName = estimate.workspace.name;
    const estimateName =
      estimate.title?.trim() || estimate.estimateRequest?.requestNumber || companyName;
    const daysUntilDue = getDaysUntilDue(installment.dueDate);

    const html = await render(
      PaymentReminderEmail({
        locale: emailLocale,
        customerName: customer?.fullName,
        companyName,
        estimateName,
        estimateNumber: estimate.estimateRequest?.requestNumber,
        installmentName: installment.name,
        amountDue: formatCurrency(remaining, emailLocale, currency),
        dueDate: installment.dueDate
          ? format(parseISO(installment.dueDate), "d MMMM yyyy", {
              locale: emailLocale === "en" ? enUS : pl,
            })
          : null,
        daysOverdue: daysUntilDue != null && daysUntilDue < 0 ? -daysUntilDue : null,
      }),
    );

    const result = await getResend().emails.send({
      from: getEmailFromAddress(),
      to: resolveDeliveryEmail(email),
      replyTo: resolveReplyToEmail({
        companyEmail: estimate.workspace.settings?.companyEmail,
        sendingUserEmail: user.email,
      }),
      subject: buildDevEmailSubject(email, buildPaymentReminderSubject(emailLocale, estimateName)),
      html,
    });

    if (result.error) {
      console.error("[payment reminder] provider rejected", result.error.message);
      return { success: false, error: "failed" };
    }

    await logEstimateActivity({
      estimateId: estimate.id,
      workspaceId: input.workspaceId,
      actorType: "USER",
      actorUserId: user.id,
      category: "FINANCIAL",
      action: ESTIMATE_ACTIVITY_ACTIONS.payment_reminder_sent,
      metadata: {
        installmentId: installment.id,
        installmentName: installment.name,
        paymentAmount: remaining,
        currency,
        email,
      },
    });

    revalidateEstimatePaths(input.locale, input.workspaceSlug, estimate.id);

    return { success: true, data: { email } };
  } catch (error) {
    if (!(error instanceof PermissionError)) {
      console.error("[payment reminder]", error);
    }
    return { success: false, error: "failed" };
  }
}
