import { exec as execCallback } from "node:child_process";
import { promisify } from "node:util";
import { readAwsProfileData } from "./aws-ini";

const exec = promisify(execCallback);

function credentialsFromEnv() {
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();

  if (!accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: process.env.AWS_SESSION_TOKEN?.trim() || undefined,
    source: "environment variables",
    profileName: process.env.AWS_PROFILE || "default",
  };
}

function credentialsFromSection(section, source, profileName) {
  const accessKeyId = section?.aws_access_key_id?.trim();
  const secretAccessKey = section?.aws_secret_access_key?.trim();

  if (!accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    accessKeyId,
    secretAccessKey,
    sessionToken: section.aws_session_token?.trim() || undefined,
    source,
    profileName,
  };
}

async function credentialsFromProcess(command, profileName) {
  const { stdout } = await exec(command, {
    timeout: 15000,
    maxBuffer: 1024 * 1024,
    env: process.env,
    shell: "/bin/zsh",
  });

  const parsed = JSON.parse(stdout);
  if (!parsed.AccessKeyId || !parsed.SecretAccessKey) {
    throw new Error("credential_process returned an invalid payload.");
  }

  return {
    accessKeyId: parsed.AccessKeyId,
    secretAccessKey: parsed.SecretAccessKey,
    sessionToken: parsed.SessionToken || undefined,
    source: `credential_process (${profileName})`,
    profileName,
  };
}

export async function resolveAwsCredentials() {
  const envCredentials = credentialsFromEnv();
  if (envCredentials) {
    return envCredentials;
  }

  const profileData = await readAwsProfileData();
  let processError = null;

  if (profileData.configSection?.credential_process) {
    try {
      return await credentialsFromProcess(
        profileData.configSection.credential_process,
        profileData.profileName
      );
    } catch (error) {
      processError = error;
    }
  }

  const sharedCredentials = credentialsFromSection(
    profileData.credentialsSection,
    `shared credentials file (${profileData.profileName})`,
    profileData.profileName
  );
  if (sharedCredentials) {
    return sharedCredentials;
  }

  const configCredentials = credentialsFromSection(
    profileData.configSection,
    `shared config file (${profileData.profileName})`,
    profileData.profileName
  );
  if (configCredentials) {
    return configCredentials;
  }

  const suffix = processError ? ` credential_process error: ${processError.message}` : "";
  throw new Error(
    "AWS credentials could not be resolved from environment variables, ~/.aws/credentials, or credential_process." +
      suffix
  );
}

export async function resolveDefaultAwsRegion() {
  const envRegion = process.env.AWS_REGION?.trim() || process.env.AWS_DEFAULT_REGION?.trim();
  if (envRegion) {
    return envRegion;
  }

  const profileData = await readAwsProfileData();
  return profileData.configSection?.region?.trim() || null;
}

export async function describeCredentialSource() {
  try {
    const credentials = await resolveAwsCredentials();
    return {
      ready: true,
      source: credentials.source,
      profileName: credentials.profileName,
    };
  } catch (error) {
    return {
      ready: false,
      source: null,
      profileName: process.env.AWS_PROFILE || "default",
      error: error.message,
    };
  }
}
