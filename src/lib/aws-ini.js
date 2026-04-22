import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function awsFilePath(kind) {
  const home = os.homedir();
  if (kind === "credentials") {
    return process.env.AWS_SHARED_CREDENTIALS_FILE || path.join(home, ".aws", "credentials");
  }
  return process.env.AWS_CONFIG_FILE || path.join(home, ".aws", "config");
}

async function readFileIfExists(filePath) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return "";
    }
    throw error;
  }
}

export function parseIni(text) {
  const sections = { default: {} };
  let currentSection = sections.default;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) {
      continue;
    }

    if (line.startsWith("[") && line.endsWith("]")) {
      const name = line.slice(1, -1).trim();
      sections[name] = sections[name] || {};
      currentSection = sections[name];
      continue;
    }

    const match = rawLine.match(/^\s*([^=:#]+?)\s*[=:]\s*(.*)\s*$/);
    if (!match) {
      continue;
    }

    const key = match[1].trim();
    const value = match[2].trim();
    currentSection[key] = value;
  }

  return sections;
}

function resolveProfileSection(sections, profileName, fileKind) {
  if (fileKind === "config") {
    if (profileName === "default") {
      return sections.default || sections["profile default"] || {};
    }
    return sections[`profile ${profileName}`] || sections[profileName] || {};
  }

  return sections[profileName] || (profileName === "default" ? sections.default || {} : {});
}

export async function readAwsProfileData() {
  const profileName = process.env.AWS_PROFILE || "default";
  const credentialsPath = awsFilePath("credentials");
  const configPath = awsFilePath("config");

  const [credentialsText, configText] = await Promise.all([
    readFileIfExists(credentialsPath),
    readFileIfExists(configPath),
  ]);

  const credentialsSections = parseIni(credentialsText);
  const configSections = parseIni(configText);

  return {
    profileName,
    credentialsPath,
    configPath,
    credentialsSection: resolveProfileSection(credentialsSections, profileName, "credentials"),
    configSection: resolveProfileSection(configSections, profileName, "config"),
  };
}
