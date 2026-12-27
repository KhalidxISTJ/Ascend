const { LocalNotifications } = (typeof Capacitor !== "undefined") ? Capacitor.Plugins : {};
const deckList = document.getElementById("deck-list");
const newDeckInput = document.getElementById("newDeckInput");
const deckBtn = document.getElementById("deck-Btn");
const newDeckCard = document.getElementById("new-deck-card")
const deckDetails = document.getElementById("deck-detail")
const deckKey = getPrefix() + "deckList"
const decks = JSON.parse(localStorage.getItem(deckKey)) || []


decks.forEach((deck) => {
    deck.cards.forEach((card) => {
        if (card.stability === undefined) {
            card.difficulty = null
            card.stability = null
            card.lastReviewed = null
            card.reviewCount = 0
        }
    })
})
localStorage.setItem(deckKey, JSON.stringify(decks))
let currentIndex = 0
let editMode = false
let renameMode = false

function saveDecks() {
    localStorage.setItem(deckKey, JSON.stringify(decks))
    localStorage.setItem(deckKey + "_modifiedAt", Date.now())
    syncPush()
}

async function testNotification() {
    const result = await LocalNotifications.requestPermissions();
    await LocalNotifications.schedule({
        notifications: [
            {
                title: "Codex Test",
                body: "If you see this, notifications work!",
                id: 1,
                schedule: { at: new Date(Date.now() + 10000) }
            }
        ]
    });
}
deckBtn.addEventListener("click", () => {
    const input = newDeckInput.value.trim()
    if (input === "") { return }
    const newDeck = { name: input, timerOn: false, timerSeconds: 10, cards: [] }
    decks.push(newDeck)
    saveDecks()
    renderDecks()
    newDeckInput.value = ""
})
const reviewAllBtn = document.createElement("button")
reviewAllBtn.className = "review-all-btn"
const sessionSizeKey = getPrefix() + "codexSessionSize"
function getSessionSize() {
    const saved = localStorage.getItem(sessionSizeKey)
    if (saved === "all") { return Infinity }
    return saved === null ? 20 : Number(saved)
}

const sessionSizeSelect = document.createElement("select")
sessionSizeSelect.className = "session-size"
sessionSizeSelect.setAttribute("aria-label", "Cards per review session")
    ;[["15", "15 per session"], ["20", "20 per session"], ["30", "30 per session"], ["all", "All due"]].forEach(([value, label]) => {
        const option = document.createElement("option")
        option.value = value
        option.textContent = label
        sessionSizeSelect.appendChild(option)
    })
sessionSizeSelect.value = localStorage.getItem(sessionSizeKey) || "20"
sessionSizeSelect.addEventListener("change", () => {
    localStorage.setItem(sessionSizeKey, sessionSizeSelect.value)
})

const codexActions = document.createElement("div")
codexActions.className = "codex-actions"
codexActions.appendChild(sessionSizeSelect)
codexActions.appendChild(reviewAllBtn)
const codexTop = document.getElementById("codex-top")
if (codexTop) {
    codexTop.appendChild(codexActions)
} else {
    deckList.parentNode.insertBefore(codexActions, deckList)
}
reviewAllBtn.addEventListener("click", () => {
    openReview({ name: "All decks", cards: decks.flatMap(d => d.cards) })
})

// =====================================================
// CARD TEXT
// Cards can hold simple HTML (<br>, <b>, <img ...>). Anything else is shown exactly as typed,
// so Java like List<String> or a && b looks right.
// =====================================================

const CARD_HTML = /<\/?(br|hr|b|i|u|s|em|strong|small|mark|p|div|span|sub|sup|code|pre|ul|ol|li|h[1-6]|table|tr|td|th)\s*\/?>|<(img|a|p|div|span|font)\s+[a-z-]+\s*=|&(#\d+|#x[0-9a-f]+|[a-z]+[0-9]*);/i

function showCardText(element, text) {
    const value = String(text ?? "")
    if (CARD_HTML.test(value)) { element.innerHTML = value } else { element.textContent = value }
}

function plainCardText(text) {
    const value = String(text ?? "")
    if (!CARD_HTML.test(value)) { return value }
    return new DOMParser().parseFromString(value.replace(/<(br|\/p|\/div|\/li)\b[^>]*>/gi, " "), "text/html").body.textContent
}

// =====================================================
// SEARCH (every deck, fronts and backs)
// Capitals, accents and Arabic vowel marks do not matter.
// =====================================================

const SEARCH_LIMIT = 50
const codexSearch = document.createElement("div")
codexSearch.className = "codex-search"
const searchInput = document.createElement("input")
searchInput.type = "search"
searchInput.id = "codexSearchInput"
searchInput.placeholder = "Search your cards"
searchInput.autocomplete = "off"
searchInput.setAttribute("aria-label", "Search your cards")
const searchResults = document.createElement("div")
searchResults.className = "search-results"
searchResults.hidden = true
codexSearch.appendChild(searchInput)
codexSearch.appendChild(searchResults)
deckList.parentNode.insertBefore(codexSearch, deckList)
searchInput.addEventListener("input", renderSearch)

function searchable(text) {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()
}

function renderSearch() {
    const query = searchable(searchInput.value)
    searchResults.innerHTML = ""
    searchResults.hidden = query === ""
    deckList.style.display = query === "" ? "grid" : "none"
    if (query === "") { return }

    const found = []
    decks.forEach((deck) => {
        deck.cards.forEach((card, index) => {
            const front = plainCardText(card.cardFront)
            const back = plainCardText(card.cardBack)
            if (searchable(front).includes(query) || searchable(back).includes(query)) {
                found.push({ deck, index, front, back })
            }
        })
    })

    const count = document.createElement("p")
    count.className = "search-count"
    count.setAttribute("aria-live", "polite")
    count.textContent = found.length === 0 ? "No cards found." : `${found.length} ${found.length === 1 ? "card" : "cards"} found`
    if (found.length > SEARCH_LIMIT) { count.textContent += `, showing the first ${SEARCH_LIMIT}` }
    searchResults.appendChild(count)

    found.slice(0, SEARCH_LIMIT).forEach(({ deck, index, front, back }) => {
        const row = document.createElement("button")
        row.type = "button"
        row.className = "search-row"
        ;[["search-front", front], ["search-back", back], ["search-deck", deck.name]].forEach(([cls, text]) => {
            const line = document.createElement("span")
            line.className = cls
            line.dir = "auto"
            line.textContent = text
            row.appendChild(line)
        })
        row.addEventListener("click", () => {
            currentIndex = index
            editMode = false
            showDeckDetails(deck)
        })
        searchResults.appendChild(row)
    })
}

function openReview(deck) {
    deckList.style.display = "none"
    codexSearch.style.display = "none"
    codexActions.style.display = "none"
    deckDetails.style.display = "flex"
    showReviewSetup(deck)
}

function renderDecks() {
    deckList.innerHTML = ""
    let totalDue = 0
    decks.forEach((deck, index) => {
        const deckCard = document.createElement("div")
        deckCard.className = "deck-card"
        const dueCount = deck.cards.filter(card => card.nextReview <= Date.now()).length
        totalDue += dueCount

        // ---------- Top row: name + count on the left, badge on the right ----------
        const top = document.createElement("div")
        top.className = "deck-card-top"
        const titleBox = document.createElement("div")
        const h2 = document.createElement("h2")
        h2.textContent = deck.name
        const p = document.createElement("p")
        p.textContent = `${deck.cards.length} ${deck.cards.length === 1 ? "card" : "cards"}`
        titleBox.appendChild(h2)
        titleBox.appendChild(p)
        const dueBadge = document.createElement("span")
        dueBadge.className = "due-badge"
        dueBadge.textContent = dueCount === 0 ? "Caught up" : `${dueCount} due`
        if (dueCount === 0) { dueBadge.classList.add("caught-up") }
        top.appendChild(titleBox)
        top.appendChild(dueBadge)
        deckCard.appendChild(top)

        // ---------- Progress bar ----------
        const wellKnownCount = deck.cards.filter(card => card.stability !== null && card.stability >= 7).length
        const wellKnownPercent = deck.cards.length === 0 ? 0 : Math.round(wellKnownCount / deck.cards.length * 100)
        const futureReviews = deck.cards.filter(card => card.nextReview > Date.now()).map(card => card.nextReview)
        let progressText = `${wellKnownPercent}% well known`
        if (deck.cards.length === 0) {
            progressText = "No cards yet"
        } else if (dueCount === 0 && futureReviews.length > 0) {
            const days = (Math.min(...futureReviews) - Date.now()) / (1000 * 60 * 60 * 24)
            progressText = `Next review in ${formatInterval(days)}`
        }
        const progress = document.createElement("div")
        progress.className = "deck-progress"
        const bar = document.createElement("div")
        bar.className = "progress-bar"
        const fill = document.createElement("div")
        fill.className = "progress-fill"
        fill.style.width = `${wellKnownPercent}%`
        bar.appendChild(fill)
        const progressLabel = document.createElement("p")
        progressLabel.textContent = progressText
        progress.appendChild(bar)
        progress.appendChild(progressLabel)
        deckCard.appendChild(progress)

        // ---------- Buttons ----------
        const reviewBtn = document.createElement("button")
        reviewBtn.className = "review-btn"
        if (dueCount === 0) {
            reviewBtn.textContent = "Nothing due"
            reviewBtn.disabled = true
        } else {
            reviewBtn.textContent = "Review"
        }
        const openBtn = document.createElement("button")
        openBtn.textContent = "Open"
        const deletebtn = document.createElement("button")
        deletebtn.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 10v6M14 10v6"/></svg>`
        deletebtn.setAttribute("aria-label", "Delete deck")
        deletebtn.className = "delete-btn"
        const deckactions = document.createElement("div")
        deckactions.className = "deck-actions"
        deckactions.appendChild(reviewBtn)
        deckactions.appendChild(openBtn)
        deckactions.appendChild(deletebtn)
        deckCard.appendChild(deckactions)
        deletebtn.addEventListener("click", () => {
            decks.splice(decks.indexOf(deck), 1)
            saveDecks()
            renderDecks()
        })
        openBtn.addEventListener("click", () => {
            currentIndex = 0
            showDeckDetails(deck)
        })
        reviewBtn.addEventListener("click", () => {
            currentIndex = 0
            openReview(deck)
        })
        deckList.appendChild(deckCard)
    })

    deckList.appendChild(newDeckCard)
    reviewAllBtn.textContent = totalDue === 0 ? "Nothing due" : `Review all due (${totalDue})`
    reviewAllBtn.disabled = totalDue === 0
}
renderDecks()

// When newer deck data arrives from the cloud (another device, or the first pull
// finishing after this page loaded), reload the decks so we never save stale data.
document.addEventListener("dataPulled", (e) => {
    if (!e.detail.changed.includes("codexDecks")) { return }
    const fresh = JSON.parse(localStorage.getItem(deckKey)) || []
    fresh.forEach((deck) => {
        deck.cards.forEach((card) => {
            if (card.stability === undefined) {
                card.difficulty = null
                card.stability = null
                card.lastReviewed = null
                card.reviewCount = 0
            }
        })
    })
    decks.length = 0
    decks.push(...fresh)
    showDeckList()
})

function showDeckList() {
    editMode = false
    renameMode = false
    stopReviewKeys()
    renderDecks()
    codexSearch.style.display = ""
    renderSearch()   // shows the decks, or the results if something is typed in
    codexActions.style.display = ""
    deckDetails.style.display = "none"
}

function showDeckDetails(deck) {
    stopReviewKeys()
    deckList.style.display = "none"
    codexSearch.style.display = "none"
    codexActions.style.display = "none"
    deckDetails.style.display = "flex"
    deckDetails.innerHTML = ""

    // ---------- Header ----------
    const deckHeader = document.createElement("div")
    deckHeader.className = "deck-header"
    const backBtn = document.createElement("button")
    backBtn.textContent = "Back"
    backBtn.className = "back-btn"
    backBtn.addEventListener("click", showDeckList)
    deckHeader.appendChild(backBtn)
    if (renameMode) {
        const nameInput = document.createElement("input")
        nameInput.value = deck.name
        nameInput.setAttribute("aria-label", "Deck name")
        const saveName = () => {
            const newName = nameInput.value.trim()
            if (newName === "") { return }
            deck.name = newName
            saveDecks()
            renameMode = false
            showDeckDetails(deck)
        }
        nameInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { saveName() }
            if (e.key === "Escape") { renameMode = false; showDeckDetails(deck) }
        })
        const saveNameBtn = document.createElement("button")
        saveNameBtn.textContent = "Save"
        saveNameBtn.className = "primary-btn"
        saveNameBtn.addEventListener("click", saveName)
        const cancelNameBtn = document.createElement("button")
        cancelNameBtn.textContent = "Cancel"
        cancelNameBtn.className = "ghost-btn"
        cancelNameBtn.addEventListener("click", () => {
            renameMode = false
            showDeckDetails(deck)
        })
        deckHeader.appendChild(nameInput)
        deckHeader.appendChild(saveNameBtn)
        deckHeader.appendChild(cancelNameBtn)
    } else {
        const deckName = document.createElement("h2")
        deckName.textContent = deck.name
        const renameBtn = document.createElement("button")
        renameBtn.textContent = "Rename"
        renameBtn.className = "link-btn"
        renameBtn.addEventListener("click", () => {
            renameMode = true
            showDeckDetails(deck)
        })
        const headerReviewBtn = document.createElement("button")
        headerReviewBtn.textContent = "Review"
        headerReviewBtn.className = "review-btn"
        headerReviewBtn.addEventListener("click", () => { showReviewSetup(deck) })
        deckHeader.appendChild(deckName)
        deckHeader.appendChild(renameBtn)
        deckHeader.appendChild(headerReviewBtn)
    }
    deckDetails.appendChild(deckHeader)

    // ---------- Card browser ----------
    if (deck.cards.length === 0) {
        const emptyMsg = document.createElement("p")
        emptyMsg.className = "empty-msg"
        emptyMsg.textContent = "No cards yet. Add one below."
        deckDetails.appendChild(emptyMsg)
    } else {
        const browser = document.createElement("div")
        browser.className = "card-browser"

        const prevBtn = document.createElement("button")
        prevBtn.textContent = "<"
        prevBtn.className = "nav-btn"
        prevBtn.addEventListener("click", () => {
            if (currentIndex > 0) { currentIndex-- }
            editMode = false
            showDeckDetails(deck)
        })

        const cardDisplay = document.createElement("p")
        cardDisplay.className = "flashcard"
        let backShown = false
        showCardText(cardDisplay, deck.cards[currentIndex].cardFront)
        cardDisplay.addEventListener("click", () => {
            backShown = !backShown
            showCardText(cardDisplay, backShown ? deck.cards[currentIndex].cardBack : deck.cards[currentIndex].cardFront)
        })

        const nextBtn = document.createElement("button")
        nextBtn.textContent = ">"
        nextBtn.className = "nav-btn"
        nextBtn.addEventListener("click", () => {
            if (currentIndex < deck.cards.length - 1) { currentIndex++ }
            editMode = false
            showDeckDetails(deck)
        })

        browser.appendChild(prevBtn)
        browser.appendChild(cardDisplay)
        browser.appendChild(nextBtn)
        deckDetails.appendChild(browser)

        const cardMeta = document.createElement("div")
        cardMeta.className = "card-meta"
        const counter = document.createElement("span")
        counter.textContent = `Card ${currentIndex + 1} of ${deck.cards.length}`
        const infoBtn = document.createElement("button")
        infoBtn.textContent = "Card info"
        infoBtn.className = "link-btn"
        infoBtn.addEventListener("click", () => {
            const c = deck.cards[currentIndex]
            if (c.stability === null) {
                alert("Never reviewed yet")
            } else {
                const nextReviewDate = new Date(c.nextReview).toLocaleString()
                alert(`Reviewed ${c.reviewCount} times\nStability: ${c.stability.toFixed(2)} days\nDifficulty: ${c.difficulty.toFixed(1)}\nNext review: ${nextReviewDate}`)
            }
        })
        const deleteCurrent = document.createElement("button")
        deleteCurrent.textContent = "Delete card"
        deleteCurrent.className = "danger-btn"
        deleteCurrent.addEventListener("click", () => {
            deck.cards.splice(currentIndex, 1)
            if (currentIndex >= deck.cards.length && currentIndex > 0) { currentIndex-- }
            saveDecks()
            showDeckDetails(deck)
        })
        const editBtn = document.createElement("button")
        editBtn.textContent = "Edit card"
        editBtn.className = "link-btn"
        editBtn.addEventListener("click", () => {
            editMode = true
            showDeckDetails(deck)
        })
        const cardLinks = document.createElement("span")
        cardLinks.className = "card-links"
        cardLinks.appendChild(infoBtn)
        cardLinks.appendChild(editBtn)
        cardMeta.appendChild(counter)
        cardMeta.appendChild(cardLinks)
        cardMeta.appendChild(deleteCurrent)
        deckDetails.appendChild(cardMeta)

        if (editMode) {
            const current = deck.cards[currentIndex]
            const editPanel = document.createElement("div")
            editPanel.className = "add-card"
            const editTitle = document.createElement("h3")
            editTitle.textContent = "Edit card"
            const editFront = document.createElement("textarea")
            editFront.rows = 2
            editFront.value = current.cardFront
            editFront.setAttribute("aria-label", "Front")
            const editBack = document.createElement("textarea")
            editBack.rows = 2
            editBack.value = current.cardBack
            editBack.setAttribute("aria-label", "Back")
            const editActions = document.createElement("div")
            editActions.className = "edit-actions"
            const saveEdit = document.createElement("button")
            saveEdit.textContent = "Save changes"
            saveEdit.className = "primary-btn"
            saveEdit.addEventListener("click", () => {
                current.cardFront = editFront.value
                current.cardBack = editBack.value
                saveDecks()
                editMode = false
                showDeckDetails(deck)
            })
            const cancelEdit = document.createElement("button")
            cancelEdit.textContent = "Cancel"
            cancelEdit.className = "ghost-btn"
            cancelEdit.addEventListener("click", () => {
                editMode = false
                showDeckDetails(deck)
            })
            editActions.appendChild(saveEdit)
            editActions.appendChild(cancelEdit)
            editPanel.appendChild(editTitle)
            editPanel.appendChild(editFront)
            editPanel.appendChild(editBack)
            editPanel.appendChild(editActions)
            deckDetails.appendChild(editPanel)
        }
    }

    // ---------- Add a card ----------
    const addSection = document.createElement("div")
    addSection.className = "add-card"
    const addTitle = document.createElement("h3")
    addTitle.textContent = "Add a card"
    const cardFront = document.createElement("input")
    cardFront.placeholder = "Front"
    const cardBack = document.createElement("input")
    cardBack.placeholder = "Back"
    const addCard = document.createElement("button")
    addCard.textContent = "Add card"
    addCard.className = "primary-btn"
    addCard.addEventListener("click", () => {
        const newCard = {
            cardFront: cardFront.value,
            cardBack: cardBack.value,
            difficulty: null,
            stability: null,
            lastReviewed: null,
            reviewCount: 0,
            nextReview: Date.now()
        }
        deck.cards.push(newCard)
        saveDecks()
        scheduleReviewNotification()
        showDeckDetails(deck)
    })
    addSection.appendChild(addTitle)
    addSection.appendChild(cardFront)
    addSection.appendChild(cardBack)
    addSection.appendChild(addCard)
    deckDetails.appendChild(addSection)

    // ---------- More tools (bulk) ----------
    const moreTools = document.createElement("details")
    moreTools.className = "more-tools"
    const summary = document.createElement("summary")
    summary.textContent = "More tools"
    moreTools.appendChild(summary)

    const bulkAddLabel = document.createElement("h3")
    bulkAddLabel.textContent = "Bulk add"
    const bulkInput = document.createElement("textarea")
    bulkInput.rows = 6
    bulkInput.placeholder = "front|back, one per line"
    const bulkAddBtn = document.createElement("button")
    bulkAddBtn.textContent = "Bulk add"
    bulkAddBtn.className = "primary-btn"
    bulkAddBtn.addEventListener("click", () => {
        const lines = bulkInput.value.split("\n").filter(line => line.includes("|"))
        lines.forEach((line) => {
            const parts = line.split("|")
            deck.cards.push({
                cardFront: parts[0],
                cardBack: parts[1],
                difficulty: null,
                stability: null,
                lastReviewed: null,
                reviewCount: 0,
                nextReview: Date.now()
            })
        })
        saveDecks()
        scheduleReviewNotification()
        showDeckDetails(deck)
    })

    const bulkEditLabel = document.createElement("h3")
    bulkEditLabel.textContent = "Bulk edit"
    const bulkEditInput = document.createElement("textarea")
    bulkEditInput.rows = 10
    bulkEditInput.value = deck.cards.map(card => `${card.cardFront}|${card.cardBack}`).join("\n")
    const bulkEditBtn = document.createElement("button")
    bulkEditBtn.textContent = "Save bulk edit"
    bulkEditBtn.className = "primary-btn"
    bulkEditBtn.addEventListener("click", () => {
        const lines = bulkEditInput.value.split("\n").filter(line => line.includes("|"))
        const oldCards = deck.cards
        deck.cards = lines.map((line) => {
            const parts = line.split("|")
            const existing = oldCards.find(c => c.cardFront === parts[0])
            if (existing) {
                return { ...existing, cardBack: parts[1] }
            }
            return {
                cardFront: parts[0],
                cardBack: parts[1],
                difficulty: null,
                stability: null,
                lastReviewed: null,
                reviewCount: 0,
                nextReview: Date.now()
            }
        })
        saveDecks()
        scheduleReviewNotification()
        showDeckDetails(deck)
    })

    moreTools.appendChild(bulkAddLabel)
    moreTools.appendChild(bulkInput)
    moreTools.appendChild(bulkAddBtn)
    moreTools.appendChild(bulkEditLabel)
    moreTools.appendChild(bulkEditInput)
    moreTools.appendChild(bulkEditBtn)
    deckDetails.appendChild(moreTools)
}

function formatInterval(days) {
    const minutes = days * 24 * 60
    if (minutes < 60) { return `${Math.max(1, Math.round(minutes))} min` }
    if (minutes < 60 * 24) { return `${Math.round(minutes / 60)} hr` }
    const d = Math.round(days)
    return `${d} day${d === 1 ? "" : "s"}`
}
function previewStability(card, grade) {
    if (card.stability === null) {
        const startStability = { 1: 0.05, 2: 0.5, 3: 2, 4: 5 }
        return startStability[grade]
    }
    const days = (Date.now() - card.lastReviewed) / (1000 * 60 * 60 * 24)
    const retrievability = calculateRetrievability(card.stability, days)
    if (grade === 1) {
        return calculateNewStabilityOnLapse(card.stability, card.difficulty, retrievability)
    }
    return calculateNewStabilityOnSuccess(card.stability, card.difficulty, retrievability, grade)
}
let reviewKeyHandler = null
let reviewTimerInterval = null
let reviewAutoTimeout = null
function stopReviewKeys() {
    if (reviewKeyHandler) {
        document.removeEventListener("keydown", reviewKeyHandler)
        reviewKeyHandler = null
    }
    // Also stop any review timer (session countdown, card countdown, auto-grade)
    if (reviewTimerInterval) {
        clearInterval(reviewTimerInterval)
        reviewTimerInterval = null
    }
    if (reviewAutoTimeout) {
        clearTimeout(reviewAutoTimeout)
        reviewAutoTimeout = null
    }
}

// =====================================================
// REVIEW SETTINGS (the screen shown before a review starts)
// Saved on this device only, like the session size.
// =====================================================

const REVIEW_DEFAULTS = { order: "shuffle", side: "front", timerMode: "off", sessionMinutes: 10, cardSeconds: 20 }
const reviewSettingsKey = getPrefix() + "codexReviewSettings"

function getReviewSettings() {
    let saved = null
    try {
        saved = JSON.parse(localStorage.getItem(reviewSettingsKey))
    } catch (error) {
        saved = null
    }
    const s = { ...REVIEW_DEFAULTS, ...(saved || {}) }
    if (s.order !== "created") { s.order = "shuffle" }
    if (!["front", "back", "mixed"].includes(s.side)) { s.side = "front" }
    if (!["off", "session", "card"].includes(s.timerMode)) { s.timerMode = "off" }
    s.sessionMinutes = Number(s.sessionMinutes) > 0 ? Number(s.sessionMinutes) : REVIEW_DEFAULTS.sessionMinutes
    s.cardSeconds = Number(s.cardSeconds) > 0 ? Number(s.cardSeconds) : REVIEW_DEFAULTS.cardSeconds
    return s
}

function saveReviewSettings(settings) {
    localStorage.setItem(reviewSettingsKey, JSON.stringify(settings))
}

function showReviewSetup(deck) {
    stopReviewKeys()
    deckDetails.innerHTML = ""

    const backBtn = document.createElement("button")
    backBtn.textContent = "Back"
    backBtn.className = "back-btn"
    backBtn.addEventListener("click", showDeckList)
    const top = document.createElement("div")
    top.className = "review-top"
    top.appendChild(backBtn)
    deckDetails.appendChild(top)

    const settings = getReviewSettings()
    const dueCount = deck.cards.filter(card => card.nextReview <= Date.now()).length

    const panel = document.createElement("div")
    panel.className = "review-setup"
    const title = document.createElement("h3")
    title.textContent = "Review settings"
    const sub = document.createElement("p")
    sub.className = "setup-sub"
    sub.textContent = `${deck.name}: ${dueCount} ${dueCount === 1 ? "card" : "cards"} due`
    panel.appendChild(title)
    panel.appendChild(sub)

    function makeSelect(id, options, value) {
        const select = document.createElement("select")
        select.id = id
        options.forEach(([optionValue, label]) => {
            const option = document.createElement("option")
            option.value = optionValue
            option.textContent = label
            select.appendChild(option)
        })
        select.value = value
        return select
    }

    function makeNumber(id, min, max, value) {
        const input = document.createElement("input")
        input.type = "number"
        input.id = id
        input.min = min
        input.max = max
        input.step = 1
        input.value = value
        input.setAttribute("inputmode", "numeric")
        return input
    }

    function makeRow(labelText, control) {
        const row = document.createElement("div")
        row.className = "setup-row"
        const label = document.createElement("label")
        label.textContent = labelText
        label.htmlFor = control.id
        row.appendChild(label)
        row.appendChild(control)
        return row
    }

    const orderSelect = makeSelect("setup-order", [["shuffle", "Shuffled"], ["created", "Created order"]], settings.order)
    const sideSelect = makeSelect("setup-side", [["front", "Front"], ["back", "Back (reverse)"], ["mixed", "Mixed"]], settings.side)
    const sizeSelect = makeSelect(
        "setup-size",
        [["15", "15 cards"], ["20", "20 cards"], ["30", "30 cards"], ["all", "All due"]],
        localStorage.getItem(sessionSizeKey) || "20",
    )
    const timerSelect = makeSelect("setup-timer", [["off", "Off"], ["session", "Per session"], ["card", "Per card"]], settings.timerMode)
    const minutesInput = makeNumber("setup-minutes", 1, 120, settings.sessionMinutes)
    const secondsInput = makeNumber("setup-seconds", 3, 300, settings.cardSeconds)

    const minutesRow = makeRow("Minutes for the whole review", minutesInput)
    const secondsRow = makeRow("Seconds for each card", secondsInput)

    const hint = document.createElement("p")
    hint.className = "setup-hint"

    function updateTimerRows() {
        minutesRow.hidden = timerSelect.value !== "session"
        secondsRow.hidden = timerSelect.value !== "card"
        if (timerSelect.value === "session") {
            hint.textContent = "One countdown for the whole review. When time runs out, the review ends."
        } else if (timerSelect.value === "card") {
            hint.textContent = "If you have not flipped the card when time runs out, the answer is shown and the card is marked Again. Flipping the card stops the timer."
        } else {
            hint.textContent = "No timer."
        }
    }
    timerSelect.addEventListener("change", updateTimerRows)
    updateTimerRows()

    panel.appendChild(makeRow("Card order", orderSelect))
    panel.appendChild(makeRow("Side you see first", sideSelect))
    panel.appendChild(makeRow("Cards per review", sizeSelect))
    panel.appendChild(makeRow("Timer", timerSelect))
    panel.appendChild(minutesRow)
    panel.appendChild(secondsRow)
    panel.appendChild(hint)

    const startBtn = document.createElement("button")
    startBtn.className = "setup-start"
    startBtn.id = "setup-start"
    startBtn.textContent = dueCount === 0 ? "Nothing due" : "Start review"
    startBtn.disabled = dueCount === 0
    startBtn.addEventListener("click", () => {
        const minutes = Math.min(120, Math.max(1, Math.round(Number(minutesInput.value) || settings.sessionMinutes)))
        const seconds = Math.min(300, Math.max(3, Math.round(Number(secondsInput.value) || settings.cardSeconds)))
        saveReviewSettings({
            order: orderSelect.value,
            side: sideSelect.value,
            timerMode: timerSelect.value,
            sessionMinutes: minutes,
            cardSeconds: seconds,
        })
        localStorage.setItem(sessionSizeKey, sizeSelect.value)
        sessionSizeSelect.value = sizeSelect.value
        startReview(deck)
    })
    panel.appendChild(startBtn)

    deckDetails.appendChild(panel)
}

function startReview(deck, session = { total: null, done: 0 }) {
    stopReviewKeys()
    // The review settings are read once per session (Review more starts a new session)
    if (!session.settings) { session.settings = getReviewSettings() }
    const settings = session.settings
    if (!session.history) { session.history = [] }   // graded cards of this session, for Undo
    deckDetails.innerHTML = ""
    const backBtn = document.createElement("button")
    backBtn.textContent = "Back"
    backBtn.className = "back-btn"
    backBtn.addEventListener("click", showDeckList)
    const reviewTop = document.createElement("div")
    reviewTop.className = "review-top"
    reviewTop.appendChild(backBtn)
    const undoBtn = document.createElement("button")
    undoBtn.textContent = "↩ Undo"
    undoBtn.className = "back-btn undo-btn"
    undoBtn.setAttribute("aria-label", "Undo the last grade")
    undoBtn.hidden = session.history.length === 0
    undoBtn.addEventListener("click", undoGrade)
    reviewTop.appendChild(undoBtn)
    deckDetails.appendChild(reviewTop)

    // Puts the last graded card back exactly as it was and shows it again
    function undoGrade() {
        const last = session.history.pop()
        if (!last) { return }
        Object.assign(last.card, last.before)
        session.done--
        session.next = { card: last.card, reversed: last.reversed }
        saveDecks()
        scheduleReviewNotification()
        startReview(deck, session)
    }

    const dueCards = deck.cards.filter(card => card.nextReview <= Date.now())
    if (session.total === null && dueCards.length > 0) {
        session.total = Math.min(dueCards.length, getSessionSize())
        if (settings.timerMode === "session") {
            session.endsAt = Date.now() + settings.sessionMinutes * 60 * 1000
        }
    }
    const timeUp = !!session.endsAt && Date.now() >= session.endsAt
    if (dueCards.length === 0 || session.done >= session.total || timeUp) {
        if (timeUp) { undoBtn.hidden = true }   // no time left to grade the card again
        const done = document.createElement("p")
        done.className = "review-done"
        const cardWord = session.done === 1 ? "card" : "cards"
        if (session.done > 0) {
            done.textContent = timeUp
                ? `Time's up. You reviewed ${session.done} ${cardWord}.`
                : `All done. You reviewed ${session.done} ${cardWord}.`
        } else {
            done.textContent = timeUp ? "Time's up." : "No cards due right now"
        }
        deckDetails.appendChild(done)
        if (dueCards.length > 0) {
            const more = document.createElement("p")
            more.className = "review-info"
            more.textContent = `${dueCards.length} more ${dueCards.length === 1 ? "card is" : "cards are"} due.`
            deckDetails.appendChild(more)
            const moreBtn = document.createElement("button")
            moreBtn.textContent = "Review more"
            moreBtn.className = "review-all-btn"
            moreBtn.addEventListener("click", () => { startReview(deck) })
            deckDetails.appendChild(moreBtn)
        }
        return
    }

    const undone = session.next && dueCards.includes(session.next.card) ? session.next : null
    session.next = null
    const card = undone
        ? undone.card
        : settings.order === "created"
            ? dueCards[0]
            : dueCards[Math.floor(Math.random() * dueCards.length)]

    // Reverse: he sees the back and guesses the front. A card with an empty back stays normal.
    const reversed = undone
        ? undone.reversed
        : plainCardText(card.cardBack).trim() !== "" && (settings.side === "back" || (settings.side === "mixed" && Math.random() < 0.5))
    const question = reversed ? card.cardBack : card.cardFront
    const answer = reversed ? card.cardFront : card.cardBack

    // ---------- Counter + progress ----------
    const progress = document.createElement("div")
    progress.className = "review-progress"
    const count = document.createElement("p")
    count.className = "review-count"
    const totalDueNote = dueCards.length > session.total - session.done ? ` (${dueCards.length} due)` : ""
    count.textContent = `Card ${session.done + 1} of ${session.total}${totalDueNote}`
    const bar = document.createElement("div")
    bar.className = "progress-bar"
    const fill = document.createElement("div")
    fill.className = "progress-fill"
    fill.style.width = `${Math.round(session.done / session.total * 100)}%`
    bar.appendChild(fill)
    progress.appendChild(count)
    progress.appendChild(bar)
    deckDetails.appendChild(progress)

    // ---------- Flip card ----------
    const review = document.createElement("p")
    review.className = "flashcard"
    showCardText(review, question)
    let answerShown = false
    let locked = false     // true while the per-card timer is showing the answer before auto-grading
    let cardTimer = null   // set below when the per-card timer is on
    let goNext = null      // set when time runs out: moves on to the next card
    function flip() {
        if (locked) { return }
        answerShown = !answerShown
        showCardText(review, answerShown ? answer : question)
        // Seeing the answer stops the per-card timer
        if (cardTimer) {
            cardTimer.stop()
            cardTimer = null
        }
    }
    review.addEventListener("click", flip)
    deckDetails.appendChild(review)

    const flipHint = document.createElement("p")
    flipHint.className = "review-info"
    flipHint.textContent = reversed ? "Reversed: this is the back. Tap the card to see the front" : "Tap the card to flip it"
    deckDetails.appendChild(flipHint)

    function gradeCard(grade, fromTimer = false, advance = true) {
        if (locked && !fromTimer) { return }
        const startDifficulty = { 1: 8, 2: 6, 3: 5, 4: 3 }
        const now = Date.now()
        const newStability = previewStability(card, grade)
        const newDifficulty = card.stability === null
            ? startDifficulty[grade]
            : calculateNewDifficulty(card.difficulty, grade)

        session.history.push({
            card,
            reversed,
            before: {
                difficulty: card.difficulty,
                stability: card.stability,
                lastReviewed: card.lastReviewed,
                reviewCount: card.reviewCount,
                nextReview: card.nextReview
            }
        })
        card.difficulty = newDifficulty
        card.stability = newStability
        card.lastReviewed = now
        card.reviewCount = (card.reviewCount || 0) + 1
        card.nextReview = now + (newStability * 24 * 60 * 60 * 1000)

        saveDecks()
        scheduleReviewNotification()
        session.done++
        undoBtn.hidden = false
        if (advance) { startReview(deck, session) }
    }

    // ---------- Grade buttons ----------
    const gradeButtons = document.createElement("div")
    gradeButtons.className = "grade-buttons"
    const grades = [
        { label: "Again", grade: 1, cls: "grade-again" },
        { label: "Hard", grade: 2, cls: "grade-hard" },
        { label: "Good", grade: 3, cls: "grade-good" },
        { label: "Easy", grade: 4, cls: "grade-easy" }
    ]
    grades.forEach((g) => {
        const btn = document.createElement("button")
        btn.className = `grade-btn ${g.cls}`
        const name = document.createElement("span")
        name.textContent = g.label
        const hint = document.createElement("span")
        hint.textContent = formatInterval(previewStability(card, g.grade))
        btn.appendChild(name)
        btn.appendChild(hint)
        btn.addEventListener("click", () => { gradeCard(g.grade) })
        gradeButtons.appendChild(btn)
    })
    deckDetails.appendChild(gradeButtons)

    const info = document.createElement("p")
    info.className = "review-info"
    info.textContent = card.stability === null
        ? "Never reviewed yet"
        : `Reviewed ${card.reviewCount} ${card.reviewCount === 1 ? "time" : "times"}. Difficulty ${card.difficulty.toFixed(1)}. Memory lasts about ${formatInterval(card.stability)}.`
    deckDetails.appendChild(info)

    // ---------- Keyboard: Space flips, 1-4 grades, U undoes ----------
    reviewKeyHandler = (e) => {
        const tag = e.target.tagName
        if (tag === "INPUT" || tag === "TEXTAREA") { return }
        if (e.key === " " || e.key === "Enter") {
            if (tag === "BUTTON") { return }
            e.preventDefault()
            if (locked && goNext) { goNext() } else { flip() }
        } else if (["1", "2", "3", "4"].includes(e.key)) {
            gradeCard(Number(e.key))
        } else if (e.key.toLowerCase() === "u" && !e.ctrlKey && !e.metaKey && !e.altKey) {
            undoGrade()
        }
    }
    document.addEventListener("keydown", reviewKeyHandler)

    // ---------- Timers (chosen on the review settings screen) ----------
    if (settings.timerMode === "session" && session.endsAt) {
        const sessionLabel = document.createElement("p")
        sessionLabel.className = "review-timer"
        progress.appendChild(sessionLabel)
        const tickSession = () => {
            const left = Math.max(0, session.endsAt - Date.now())
            const mins = Math.floor(left / 60000)
            const secs = Math.floor((left % 60000) / 1000)
            sessionLabel.textContent = `⏱ ${mins}:${String(secs).padStart(2, "0")} left`
            if (left <= 0) {
                clearInterval(reviewTimerInterval)
                reviewTimerInterval = null
                startReview(deck, session)   // shows the "Time's up" screen
            }
        }
        tickSession()
        reviewTimerInterval = setInterval(tickSession, 250)
    }

    if (settings.timerMode === "card") {
        const totalMs = settings.cardSeconds * 1000
        const cardEndsAt = Date.now() + totalMs
        const timerBox = document.createElement("div")
        timerBox.className = "card-timer"
        const cardLabel = document.createElement("span")
        cardLabel.className = "card-timer-label"
        const track = document.createElement("div")
        track.className = "card-timer-track"
        const timerFill = document.createElement("div")
        timerFill.className = "card-timer-fill"
        track.appendChild(timerFill)
        timerBox.appendChild(cardLabel)
        timerBox.appendChild(track)
        progress.appendChild(timerBox)

        const tickCard = () => {
            const left = Math.max(0, cardEndsAt - Date.now())
            cardLabel.textContent = `⏱ ${Math.ceil(left / 1000)}s`
            timerFill.style.width = `${left / totalMs * 100}%`
            if (left > 0) { return }

            // Time ran out with the front still showing: show the answer and mark it Again.
            // The answer stays up until he taps Next, so there is time to read it.
            clearInterval(reviewTimerInterval)
            reviewTimerInterval = null
            locked = true
            showCardText(review, answer)
            cardLabel.textContent = "⏱ Time's up. Marked Again."
            cardLabel.classList.add("expired")
            flipHint.textContent = "Read the answer, then tap Next"
            gradeCard(1, true, false)
            goNext = () => { startReview(deck, session) }
            gradeButtons.style.display = "none"
            const nextBtn = document.createElement("button")
            nextBtn.className = "primary-btn next-btn"
            nextBtn.textContent = "Next"
            nextBtn.addEventListener("click", goNext)
            gradeButtons.parentNode.insertBefore(nextBtn, gradeButtons)
        }
        tickCard()
        reviewTimerInterval = setInterval(tickCard, 100)
        cardTimer = {
            stop() {
                clearInterval(reviewTimerInterval)
                reviewTimerInterval = null
                cardLabel.textContent = "⏱ Answer shown"
            },
        }
    }
}
window.testNotification = testNotification;
function getEarliestReview() {
    let earliest = null
    decks.forEach((deck) => {
        deck.cards.forEach((card) => {
            if (card.nextReview > Date.now() && (earliest === null || card.nextReview < earliest)) {
                earliest = card.nextReview
            }
        })
    })
    return earliest
}
function calculateRetrievability(stability, daysSinceLastReview) {
    return Math.pow(1 + 0.2345 * daysSinceLastReview / stability, -0.5)
}
function calculateNewStabilityOnSuccess(stability, difficulty, retrievability, grade) {
    const difficultyPenalty = 11 - difficulty
    const stabilitySaturation = Math.pow(stability, -0.1192)
    const retrievabilityBonus = Math.exp(1.01925 * (1 - retrievability)) - 1

    let hardPenalty = 1
    if (grade === 2) { hardPenalty = 0.2315 }

    let easyBonus = 1
    if (grade === 4) { easyBonus = 2.9898 }

    const multiplier = 1 + difficultyPenalty * stabilitySaturation * retrievabilityBonus * hardPenalty * easyBonus * Math.exp(1.54575)

    return stability * multiplier
}
function calculateNewStabilityOnLapse(stability, difficulty, retrievability) {
    const difficultyFactor = Math.pow(difficulty, -0.11)
    const stabilityFactor = Math.pow(stability + 1, 0.29605)
    const retrievabilityFactor = Math.exp(2.2698 * (1 - retrievability))
    const lapseStability = difficultyFactor * stabilityFactor * retrievabilityFactor * 1.9395
    return Math.min(lapseStability, stability)
}
function calculateNewDifficulty(difficulty, grade) {
    const delta = -1.4604 * (grade - 3)
    let newDifficulty = difficulty + delta * (10 - difficulty) / 9
    newDifficulty = Math.min(10, Math.max(1, newDifficulty))
    return newDifficulty
}
async function scheduleReviewNotification() {
    const earliest = getEarliestReview()
    if (!LocalNotifications || !LocalNotifications.cancel) {
        return
    }
    if (earliest === null) {
        return
    }
    await LocalNotifications.cancel({ notifications: [{ id: 1 }] })
    await LocalNotifications.schedule({
        notifications: [
            {
                title: "Codex",
                body: "Cards are due for review!",
                id: 1,
                schedule: { at: new Date(earliest) }
            }
        ]
    });
}