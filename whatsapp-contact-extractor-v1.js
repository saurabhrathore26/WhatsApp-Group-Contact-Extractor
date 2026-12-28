(() => {
    const rowSelector = '[data-testid="cell-frame-container"]';
    const dialogs = [...document.querySelectorAll('div[role="dialog"]')]
        .filter(dialog => dialog.querySelector(rowSelector) && dialog.getClientRects().length);
    if (dialogs.length !== 1) {
        throw new Error("Open just the Search members dialog and wait for members to appear.");
    }
    const dialog = dialogs[0];
    const subject = document.querySelector('span[data-testid~="group-info-drawer-subject-input-read-only"]');
    const groupName = subject?.textContent.trim()
        .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, "-")
        .replace(/\s+/g, " ").replace(/[. ]+$/, "");
    if (!groupName) console.warn("Group name unavailable; using whatsapp_group_contacts.csv.");
    const filename = `${groupName || "whatsapp_group_contacts"}.csv`;
    let list = dialog.querySelector(rowSelector).parentElement;
    while (list !== dialog && !/(auto|scroll)/.test(getComputedStyle(list).overflowY)) {
        list = list.parentElement;
    }

    const contacts = new Map();
    const phone = /^\+?\d[\d\s()-]{7,}\d$/;
    const clean = text => text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim();
    function collect() {
        for (const row of dialog.querySelectorAll(rowSelector)) {
            const title = row.querySelector('[data-testid="cell-frame-title"]');
            const name = title?.querySelector("span[title]")?.title.trim()
                || title?.querySelector('span[dir="auto"]')?.innerText.trim() || "";
            const secondary = row.querySelector('[data-testid="cell-frame-secondary"]');
            const candidates = secondary?.querySelectorAll('[aria-colindex="1"] span[dir="auto"]');
            const spans = candidates?.length ? candidates : row.querySelectorAll('span[dir="auto"]');
            const number = [...spans].map(span => clean(span.innerText))
                .find(text => phone.test(text)) || (phone.test(clean(name)) ? clean(name) : "");
            if (!number) continue;
            const key = number.replace(/\D/g, "");
            const previous = contacts.get(key);
            const isAdmin = !!row.querySelector('[data-testid="group-admin-marker"]');
            const display = phone.test(clean(name)) ? "" : name;
            if (!previous || (!previous.name && display) ||
                (display.startsWith("~") && !previous.name.startsWith("~"))) {
                contacts.set(key, { name: display, number, isAdmin: isAdmin || !!previous?.isAdmin });
            } else if (isAdmin) {
                previous.isAdmin = true;
            }
        }
    }

    function download() {
        if (!contacts.size) throw new Error("No phone numbers found. No CSV was created.");
        const quote = value => `"${value.replace(/"/g, '""')}"`;
        const lines = ["Name,Phone Number,isadmin"];
        for (const { name, number, isAdmin } of contacts.values()) {
            const safeName = /^[\s\u200e\u200f]*[=+@-]/.test(name) ? "'" + name : name;
            lines.push(`${quote(safeName || "Unknown")},${quote(number)},${isAdmin}`);
        }
        const blob = new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        console.log(`Requested CSV download for ${contacts.size} contacts.`);
    }

    list.scrollTop = 0;
    let idle = 0;
    let stalled = 0;
    const timer = setInterval(() => {
        if (!dialog.isConnected || !list.isConnected || !dialog.getClientRects().length) {
            clearInterval(timer);
            console.warn("Member list closed. Export cancelled.");
            return;
        }
        const before = contacts.size;
        collect();
        const top = list.scrollTop;
        const bottom = top + list.clientHeight >= list.scrollHeight - 1;
        idle = bottom && contacts.size === before ? idle + 1 : 0;
        if (idle >= 40) {
            clearInterval(timer);
            download();
            return;
        }
        if (!bottom) {
            list.scrollTop += Math.max(1, Math.floor(list.clientHeight * 0.75));
            stalled = list.scrollTop === top ? stalled + 1 : 0;
            if (stalled >= 10) {
                clearInterval(timer);
                console.error("Could not scroll the member list. Export cancelled.");
            }
        }
    }, 500);
})();
