import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  ElementumConfig,
  testElementumConnection,
} from "@/backend/elementum/client";
import { Button } from "@/components/buttons/Button";
import { Toggle } from "@/components/buttons/Toggle";
import { SettingsCard } from "@/components/layout/SettingsCard";
import { AuthInputBox } from "@/components/text-inputs/AuthInputBox";
import { Divider } from "@/components/utils/Divider";
import { usePreferencesStore } from "@/stores/preferences";

type ConnectionStatus = "idle" | "testing" | "success" | "error";

export function ElementumEdit() {
  const { t } = useTranslation();
  const preferences = usePreferencesStore();
  const [status, setStatus] = useState<ConnectionStatus>("idle");
  const [statusMessage, setStatusMessage] = useState("");

  const config: ElementumConfig = {
    url: preferences.elementumUrl,
    username: preferences.elementumUsername,
    password: preferences.elementumPassword,
  };

  async function handleTest() {
    setStatus("testing");
    setStatusMessage("");
    try {
      const info = await testElementumConnection(config);
      setStatus("success");
      setStatusMessage(
        t("settings.connections.elementum.connected", {
          version: info.version,
        }),
      );
    } catch (err) {
      setStatus("error");
      setStatusMessage(
        t("settings.connections.elementum.failed", {
          message: err instanceof Error ? err.message : "Unknown error",
        }),
      );
    }
  }

  return (
    <SettingsCard>
      <div className="flex justify-between items-center gap-4">
        <div className="my-3">
          <p className="text-white font-bold mb-3">
            {t("settings.connections.elementum.title")}
          </p>
          <p className="max-w-[34rem] font-medium">
            {t("settings.connections.elementum.description")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Toggle
            onClick={() =>
              preferences.setElementumEnabled(!preferences.elementumEnabled)
            }
            enabled={preferences.elementumEnabled}
          />
        </div>
      </div>
      {preferences.elementumEnabled ? (
        <>
          <Divider marginClass="my-6 px-8 box-content -mx-8" />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <AuthInputBox
              label={t("settings.connections.elementum.urlLabel")}
              value={preferences.elementumUrl}
              onChange={(value) => preferences.setElementumUrl(value)}
              placeholder="https://elementum.spidmax.win"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <AuthInputBox
                label={t("settings.connections.elementum.loginLabel")}
                value={preferences.elementumUsername}
                onChange={(value) => preferences.setElementumUsername(value)}
                placeholder="elementum"
              />
              <AuthInputBox
                label={t("settings.connections.elementum.passwordLabel")}
                value={preferences.elementumPassword}
                onChange={(value) => preferences.setElementumPassword(value)}
                passwordToggleable
              />
            </div>
          </div>
          <div className="mt-4">
            <AuthInputBox
              label={t("settings.connections.elementum.gatewayLabel")}
              value={preferences.elementumGatewayUrl}
              onChange={(value) => preferences.setElementumGatewayUrl(value)}
              placeholder="https://elementum-gateway.spidmax.win"
            />
            <p className="max-w-[40rem] text-xs opacity-70 mt-2">
              {t("settings.connections.elementum.gatewayNote")}
            </p>
          </div>
          <div className="mt-4">
            <AuthInputBox
              label={t("settings.connections.elementum.streamLabel")}
              value={preferences.elementumStreamUrl}
              onChange={(value) => preferences.setElementumStreamUrl(value)}
              placeholder="https://stream.spidmax.win"
            />
            <p className="max-w-[40rem] text-xs opacity-70 mt-2">
              {t("settings.connections.elementum.streamNote")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 mt-5">
            <Button
              theme="secondary"
              onClick={() => {
                handleTest();
              }}
              disabled={status === "testing" || !preferences.elementumUrl}
            >
              {status === "testing"
                ? t("settings.connections.elementum.testing")
                : t("settings.connections.elementum.testButton")}
            </Button>
            {status === "success" ? (
              <p className="text-sm text-green-500">{statusMessage}</p>
            ) : null}
            {status === "error" ? (
              <p className="text-sm text-type-danger">{statusMessage}</p>
            ) : null}
          </div>
          <p className="max-w-[40rem] text-xs opacity-70 mt-4">
            {t("settings.connections.elementum.note")}
          </p>
        </>
      ) : null}
    </SettingsCard>
  );
}
