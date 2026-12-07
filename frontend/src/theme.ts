import { applyTheme } from "@cloudscape-design/components/theming";
import { applyDensity, applyMode, Density, Mode } from "@cloudscape-design/global-styles";

// Console-inspired palette (see docs/design.md). {light, dark} pairs where dark mode differs.
const ORANGE = "#FF9900";
const ORANGE_HOVER = "#EC7211";
const TEXT = "#16191F";

export function installTheme() {
  applyTheme({
    theme: {
      tokens: {
        fontFamilyBase: "'Open Sans', 'Noto Sans', 'Helvetica Neue', Arial, sans-serif",
        colorBackgroundLayoutMain: { light: "#F2F3F3", dark: "#0F1B2A" },
        colorBackgroundContainerContent: { light: "#FFFFFF", dark: "#192534" },
        colorBorderDividerDefault: { light: "#E9EBED", dark: "#414D5C" },
        colorTextBodyDefault: { light: TEXT, dark: "#D1D5DB" },
        colorTextBodySecondary: { light: "#5F6B7A", dark: "#A4ABB3" },
        colorTextLinkDefault: { light: "#0972D3", dark: "#539FE5" },
        colorTextLinkHover: { light: "#033160", dark: "#89BDEE" },
        colorBorderItemFocused: { light: "#0972D3", dark: "#539FE5" },
        colorBorderInputFocused: { light: "#0972D3", dark: "#539FE5" },
        colorTextStatusSuccess: { light: "#037F0C", dark: "#29AD32" },
        colorTextStatusError: { light: "#D91515", dark: "#FF5D64" },
        colorTextStatusWarning: { light: "#8D6605", dark: "#FBD332" },
        colorBackgroundButtonPrimaryDefault: ORANGE,
        colorBackgroundButtonPrimaryHover: ORANGE_HOVER,
        colorBackgroundButtonPrimaryActive: ORANGE_HOVER,
        colorBorderButtonPrimaryDefault: ORANGE,
        colorBorderButtonPrimaryHover: ORANGE_HOVER,
        colorBorderButtonPrimaryActive: ORANGE_HOVER,
        colorTextButtonPrimaryDefault: TEXT,
        colorTextButtonPrimaryHover: TEXT,
        colorTextButtonPrimaryActive: TEXT,
      },
    },
  });
  applyDensity(Density.Comfortable);
}

export function setDarkMode(dark: boolean) {
  applyMode(dark ? Mode.Dark : Mode.Light);
  document.documentElement.classList.toggle("cd-dark", dark);
}
