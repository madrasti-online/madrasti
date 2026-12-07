function countdownContent(c){const seconds=sessionCountdown(c.id);return seconds===null?'':`<span>Starts in</span><strong dir="ltr">${timerText(seconds)}</strong>`}
