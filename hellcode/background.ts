
    if (data?.state !== "SUCCESS" && data?.state !== "FAILURE") {
      console.log("Submission is not in a final state yet.")
      return
    }

    removeSubmissionListener()

    if (data?.status_msg !== "Accepted" || data?.state !== "SUCCESS") {
      const hyperTortureMode = await getHyperTortureMode()
      if (hyperTortureMode) {
        await resetHyperTortureStreak()
        sendUserFailedMessage()
      }
      return
    }

    // Accepted + SUCCESS is sufficient. Do not reject a valid acceptance
    // because an optional code_answer field happens to be present.
    await storage.updateStreak()
    state.leetcodeProblemSolved = true
    chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [RULE_ID]
    })

    const hyperTortureMode = await getHyperTortureMode()
    if (hyperTortureMode) {
      console.log("Hyper torture mode is enabled")
      if (state.lastAttemptedUrl) {
        chrome.tabs.update({ url: state.lastAttemptedUrl })
      }
      await updateStorage()
    } else {
      sendUserSolvedMessage(data?.lang ?? "")
    }
  } catch (error) {
    // Keep listening after network/JSON errors; a later check may provide
    // the final Accepted response.
    console.error("Error checking LeetCode submission:", error)
  }
}

async function tryResetStreak() {
  const lastCompletion = await storage.getLastCompletion()
  const yesterday = new Date().getDate() - 1
  if (lastCompletion.getDate() < yesterday) {
    await storage.resetStreak()
    return true
  }
  return false
}

export async function toggleUrlListener(toggle: boolean): Promise<void> {
  if (toggle) {
    // Save users request url for further redirect
    // Save users request url for further redirect
    state.urlListener = (details: chrome.webRequest.WebRequestBodyDetails) => {
      if (
        !isLeetCodeUrl(details.url) &&
        details.type === "main_frame" &&
        !details.url.includes("chrome-extension:")
      ) {
        state.lastAttemptedUrl = details.url
      }
      return null // return null when no BlockingResponse is needed
    }

    chrome.webRequest.onBeforeRequest.addListener(state.urlListener, {
      urls: ["<all_urls>"]
    })
  } else {
    chrome.webRequest.onBeforeRequest.removeListener(state.urlListener)
  }
}
export async function handleRedirectRule() {
  const isRedirectEnabled = await storage.getEnableRedirectOnEveryProblem()
  if (isRedirectEnabled) {
    const problemUrl = await storage.getProblemUrl()
    await setRedirectRule(problemUrl)
  } else {
    try {
      chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: [RULE_ID]
      })
      console.log("Redirect rule removed")
    } catch (error) {
      console.error("Error removing redirect rule:", error)
    }
  }
}
const getMsUntilMidnight = () => {
  const currentTime = Date.now()
  const midnight = new Date()
  midnight.setHours(24, 0, 0, 0)
  return midnight.getTime() - currentTime
}

chrome.runtime.onInstalled.addListener(async () => {
  await updateStorage()
  await tryResetStreak()
  await toggleUrlListener(await getHyperTortureMode())
})

chrome.alarms.get("midnightAlarm", (alarm) => {
  if (alarm) return
  const msUntilMidnight = getMsUntilMidnight()
  const oneDayInMinutes = 60 * 24
  chrome.alarms.create("midnightAlarm", {
    when: Date.now() + msUntilMidnight,
    periodInMinutes: oneDayInMinutes
  })
})

chrome.alarms.onAlarm.addListener(async () => {
  await updateStorage()
  await tryResetStreak()
})

// Need to add these listeners to global scope so that when the workers become inactive, they are set again
chrome.runtime.onMessage.addListener(onMessageReceived)
