const messageKeysByCode = {
  AI_DAILY_LIMIT: 'aiErrorAllowance',
  AI_TOKEN_BUDGET: 'aiErrorBudget',
  AI_ACCOUNT_NOT_FOUND: 'aiErrorSignIn',
  AI_REQUEST_IN_PROGRESS: 'aiErrorInProgress',
  AI_USAGE_BUSY: 'aiErrorUsage',
  AI_USAGE_UNAVAILABLE: 'aiErrorUsage',
  AI_PROVIDER_BUSY: 'aiErrorDemand',
  AI_PROVIDER_RATE_LIMIT: 'aiErrorDemand',
  AI_PROVIDER_QUOTA_EXHAUSTED: 'aiErrorServiceCapacity',
  AI_REQUEST_TIMEOUT: 'aiErrorNoReply',
  AI_PROVIDER_TIMEOUT: 'aiErrorNoReply',
  AI_PROVIDER_CONNECTION_ERROR: 'aiErrorServiceConnection',
  AI_PROVIDER_DNS_ERROR: 'aiErrorServiceConnection',
  AI_PROVIDER_BILLING_LIMIT: 'aiErrorUnavailable',
  AI_PROVIDER_AUTHENTICATION: 'aiErrorUnavailable',
  AI_PROVIDER_PERMISSION: 'aiErrorUnavailable',
  AI_PROVIDER_CONFIGURATION: 'aiErrorUnavailable',
  AI_MODEL_NOT_FOUND: 'aiErrorUnavailable',
  AI_NOT_CONFIGURED: 'aiErrorUnavailable',
  AI_PROVIDER_ERROR: 'aiErrorUnavailable',
  AI_RESPONSE_BLOCKED: 'aiErrorBlocked',
  AI_EMPTY_RESPONSE: 'aiErrorIncomplete',
  AI_INCOMPLETE_RESPONSE: 'aiErrorIncomplete',
  AI_INVALID_RESPONSE: 'aiErrorIncomplete',
  AI_PROVIDER_BAD_RESPONSE: 'aiErrorIncomplete',
  AI_INTERNAL_ERROR: 'aiErrorGeneral'
};

const messageKeysByStatus = {
  400: 'aiErrorSelection',
  401: 'aiErrorSignIn',
  403: 'aiErrorForbidden',
  409: 'aiErrorInProgress',
  429: 'aiErrorDemand',
  502: 'aiErrorUnavailable',
  503: 'aiErrorUnavailable',
  504: 'aiErrorNoReply'
};

export function readAiResponseError(error, { offline = false } = {}) {
  const { data, status } = error?.response ?? {};
  const code = typeof data?.code === 'string' ? data.code : undefined;
  const legacyLimit = status === 429 && !code && Boolean(data?.quota);
  const isLimit = status === 429 && (legacyLimit || code === 'AI_DAILY_LIMIT' || code === 'AI_TOKEN_BUDGET');
  let messageKey = 'aiErrorGeneral';

  if (legacyLimit) messageKey = 'aiErrorAllowance';
  else if (Object.hasOwn(messageKeysByCode, code)) messageKey = messageKeysByCode[code];
  else if (Object.hasOwn(messageKeysByStatus, status)) messageKey = messageKeysByStatus[status];
  else if (error?.code === 'AI_INVALID_API_RESPONSE') messageKey = 'aiErrorIncomplete';
  else if (!error?.response && offline) messageKey = 'aiErrorOffline';
  else if (error?.code === 'ERR_NETWORK') messageKey = 'aiErrorNetwork';
  else if (['ECONNABORTED', 'ETIMEDOUT'].includes(error?.code)) messageKey = 'aiErrorNoReply';

  return { messageKey, isLimit };
}
