import { useState, type ComponentProps } from "react";
import { useTranslations } from "@/lib/i18n";
import { Field, T } from "./ui";

export function PasswordField(props: ComponentProps<typeof Field>) {
  const t = useTranslations("account");
  const [seen, setSeen] = useState(false);
  return (
    <Field
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      secureTextEntry={!seen}
      end={
        <T size="sm" tone="primary" accessibilityRole="button" onPress={() => setSeen(!seen)} style={{ paddingVertical: 12, paddingStart: 12 }}>
          {t(seen ? "hide" : "show")}
        </T>
      }
    />
  );
}
