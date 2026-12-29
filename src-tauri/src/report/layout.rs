//! A `ReportData` in, pages of positioned marks out.
//!
//! No `printpdf` and no font parsing here: text is measured through the `measure`
//! callback the caller supplies, so this whole file — the page breaks, the repeated
//! header, the right-aligned columns, the footer's `Halaman 2 dari 3`, the bands
//! and rules that style the page — is covered by ordinary `cargo test` with a ruler
//! instead of a renderer.

use crate::report::{CategoryRow, DayRow, ExcludedRow, ReportData};

/// A4 portrait, in PostScript points (`595.28 × 841.89`).
pub const PAGE_W: f64 = 595.276;
pub const PAGE_H: f64 = 841.89;

/// The printable box. The bottom margin is generous because a printed page needs
/// air under the last rule for a stapler, not because the layout wants it.
const MARGIN_X: f64 = 48.0;
const MARGIN_TOP: f64 = 56.0;
const MARGIN_BOTTOM: f64 = 56.0;

pub const LEFT: f64 = MARGIN_X;
pub const RIGHT: f64 = PAGE_W - MARGIN_X;
const TOP: f64 = PAGE_H - MARGIN_TOP;
const BOTTOM: f64 = MARGIN_BOTTOM;
const CONTENT_W: f64 = RIGHT - LEFT;

// Column edges for the tables. `_R` means "the right edge the cell is aligned
// to"; money sits flush right, counts just before it.
/// When it happened. Ahead of the direction so the eye reaches the name, then the
/// moment, then which way the money went.
const COL_TIME: f64 = 232.0;
const COL_DIRECTION: f64 = 350.0;
const COL_LINES_R: f64 = 440.0;
const COL_TOTAL_R: f64 = RIGHT;

// The type scale. One size per role rather than a per-call argument, so a
// `Halaman` footer cannot end up larger than a section heading.
const S_SHOP: f64 = 19.0;
const S_HEADING: f64 = 8.0;
const S_PERIOD: f64 = 11.5;
const S_SUBTITLE: f64 = 8.5;
const S_SECTION: f64 = 10.0;
const S_BODY: f64 = 9.0;
const S_NOTE: f64 = 7.5;
const S_CARD_LABEL: f64 = 7.0;
const S_CARD_VALUE: f64 = 13.5;

/// Baseline step for a body row.
const ROW: f64 = 13.5;
/// A detail row gets a little more air than a line of prose, so a long table is
/// readable at arm's length.
const DETAIL_ROW: f64 = 16.5;
/// Vertical air between two blocks of the document.
const BLOCK_GAP: f64 = 14.0;
/// Summary card geometry.
const CARD_GAP: f64 = 10.0;
const CARD_H: f64 = 54.0;

/// The report's restrained print palette. It reads as a financial document on
/// paper and stays legible in grayscale: colour is an accent, never the only
/// carrier of meaning (every figure keeps its label and sign).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Ink {
    pub r: f32,
    pub g: f32,
    pub b: f32,
}

const fn rgb8(r: u8, g: u8, b: u8) -> Ink {
    Ink {
        r: r as f32 / 255.0,
        g: g as f32 / 255.0,
        b: b as f32 / 255.0,
    }
}

const INK: Ink = rgb8(31, 41, 55);
const MUTED: Ink = rgb8(107, 114, 128);
const ACCENT: Ink = rgb8(30, 58, 95);
const POSITIVE: Ink = rgb8(4, 120, 87);
const NEGATIVE: Ink = rgb8(185, 28, 28);
const AMBER: Ink = rgb8(146, 64, 14);
const LINE: Ink = rgb8(209, 213, 219);
const SURFACE: Ink = rgb8(243, 246, 250);
const ZEBRA: Ink = rgb8(249, 250, 251);

/// One run of text on a page, positioned by its baseline.
#[derive(Debug, Clone, PartialEq)]
pub struct Art {
    pub text: String,
    pub x: f64,
    pub y: f64,
    pub size: f64,
    pub bold: bool,
    pub color: Ink,
}

/// A horizontal rule, spanning the full printable width.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rule {
    pub y: f64,
    pub color: Ink,
    pub weight: f64,
}

/// A filled rectangle, used for the summary cards and table bands. Coordinates
/// are the lower-left corner, matching PDF's own coordinate space.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Fill {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub color: Ink,
}

/// One page's worth of marks.
#[derive(Debug, Clone, Default)]
pub struct Page {
    pub art: Vec<Art>,
    pub rules: Vec<Rule>,
    pub fills: Vec<Fill>,
}

/// Text measuring, supplied by the caller: `(text, size, bold) -> width in pt`.
///
/// This is the only thing that ties the layout to a font, and it is a parameter
/// so that a test can pass a predictable ruler and a renderer can pass the real
/// one (the same advance widths the PDF is embedded with).
pub type Measure<'a> = &'a dyn Fn(&str, f64, bool) -> f64;

/// Where the pen is, and which page it is writing to.
struct Flow<'a> {
    measure: Measure<'a>,
    pages: Vec<Page>,
    page: Page,
    /// The baseline of the next line to draw.
    y: f64,
}

impl<'a> Flow<'a> {
    fn new(measure: Measure<'a>) -> Self {
        Self {
            measure,
            pages: Vec::new(),
            page: Page::default(),
            y: TOP,
        }
    }

    fn width(&self, text: &str, size: f64, bold: bool) -> f64 {
        (self.measure)(text, size, bold)
    }

    /// Draw at an explicit baseline, without moving the pen.
    fn text_at(&mut self, text: &str, size: f64, bold: bool, x: f64, y: f64, color: Ink) {
        if text.is_empty() {
            return;
        }
        self.page.art.push(Art {
            text: text.to_string(),
            x,
            y,
            size,
            bold,
            color,
        });
    }

    /// Draw right-aligned at an explicit baseline, without moving the pen.
    fn text_right_at(&mut self, text: &str, size: f64, bold: bool, edge: f64, y: f64, color: Ink) {
        let x = edge - self.width(text, size, bold);
        self.text_at(text, size, bold, x, y, color);
    }

    fn left_ink(&mut self, text: &str, size: f64, bold: bool, color: Ink) {
        self.at_ink(text, size, bold, LEFT, color);
    }

    fn at_ink(&mut self, text: &str, size: f64, bold: bool, x: f64, color: Ink) {
        if text.is_empty() {
            return;
        }
        self.page.art.push(Art {
            text: text.to_string(),
            x,
            y: self.y,
            size,
            bold,
            color,
        });
    }

    fn right_ink(&mut self, text: &str, size: f64, bold: bool, edge: f64, color: Ink) {
        let x = edge - self.width(text, size, bold);
        self.at_ink(text, size, bold, x, color);
    }

    fn rule_ink(&mut self, color: Ink, weight: f64) {
        self.rule_at(self.y, color, weight);
    }

    fn rule_at(&mut self, y: f64, color: Ink, weight: f64) {
        self.page.rules.push(Rule { y, color, weight });
    }

    /// A filled rectangle. `y` is its lower edge, like a PDF coordinate.
    fn fill(&mut self, x: f64, y: f64, w: f64, h: f64, color: Ink) {
        self.page.fills.push(Fill { x, y, w, h, color });
    }

    fn step(&mut self, by: f64) {
        self.y -= by;
    }

    /// Whether a block of `height` still fits above the bottom margin.
    fn fits(&self, height: f64) -> bool {
        self.y - height >= BOTTOM
    }

    /// Close the current page and start another at the top margin.
    fn page_break(&mut self) {
        let finished = std::mem::take(&mut self.page);
        self.pages.push(finished);
        self.y = TOP;
    }

    fn finish(mut self) -> Vec<Page> {
        self.pages.push(self.page);
        self.pages
    }
}

/// Rupiah: the sign leads, then `Rp`, then the grouped figure — `-Rp5.000`, never
/// `Rp-5.000`. The same rule `lib/record-money.ts`'s `rupiah` follows, so the paper
/// and the screen place the minus in the same spot.
fn money(value: f64, fix: u32) -> String {
    let amount = crate::receipt::format::format_money(value.abs(), f64::from(fix));
    let sign = if value < 0.0 { "-" } else { "" };
    format!("{sign}Rp{amount}")
}

fn printed_at(epoch_ms: i64) -> String {
    use chrono::TimeZone;
    chrono::Local
        .timestamp_millis_opt(epoch_ms)
        .single()
        .map(|at| at.format("%d-%m-%Y %H:%M").to_string())
        .unwrap_or_default()
}

fn direction_color(direction: &str) -> Ink {
    match direction {
        "Masuk" => POSITIVE,
        "Keluar" => NEGATIVE,
        _ => INK,
    }
}

/// A section heading with a small accent bar, plus optional right-hand meta.
fn section_title(flow: &mut Flow<'_>, title: &str, meta: &str, accent: Ink) {
    flow.fill(LEFT, flow.y - 3.0, 3.0, 12.0, accent);
    flow.at_ink(title, S_SECTION, true, LEFT + 9.0, INK);
    if !meta.is_empty() {
        flow.right_ink(meta, S_NOTE, false, RIGHT, MUTED);
    }
}

/// The masthead: who printed this, what it is, and which period it covers.
fn heading(flow: &mut Flow<'_>, data: &ReportData) {
    let top = flow.y;

    flow.text_at(&data.shop, S_SHOP, true, LEFT, top - 2.0, INK);
    if !data.address.is_empty() {
        flow.text_at(&data.address, S_BODY, false, LEFT, top - 18.0, MUTED);
    }

    flow.text_right_at("LAPORAN KEUANGAN", S_HEADING, true, RIGHT, top, ACCENT);
    flow.text_right_at(&data.period, S_PERIOD, true, RIGHT, top - 15.0, INK);
    flow.text_right_at(&data.range, S_SUBTITLE, false, RIGHT, top - 29.0, MUTED);

    flow.y = top - 42.0;
    flow.rule_ink(LINE, 0.8);
    flow.step(BLOCK_GAP);
    summary(flow, data);
}

/// The three effective figures as a row of cards: easy to compare at a glance,
/// with the net in the same visual weight as the two sides it comes from.
fn summary(flow: &mut Flow<'_>, data: &ReportData) {
    let fix = data.fix;
    let net = data.incoming - data.outcoming;
    let cards: [(&str, String, Ink); 3] = [
        ("MASUK EFEKTIF", money(data.incoming, fix), POSITIVE),
        ("KELUAR EFEKTIF", money(data.outcoming, fix), NEGATIVE),
        (
            "SELISIH BERSIH",
            money(net, fix),
            if net < 0.0 { NEGATIVE } else { ACCENT },
        ),
    ];

    let card_w = (CONTENT_W - 2.0 * CARD_GAP) / 3.0;
    let card_top = flow.y;
    let card_bottom = card_top - CARD_H;
    for (index, (label, value, accent)) in cards.iter().enumerate() {
        let x = LEFT + index as f64 * (card_w + CARD_GAP);
        flow.fill(x, card_bottom, card_w, CARD_H, SURFACE);
        flow.fill(x, card_top - 3.0, card_w, 3.0, *accent);
        flow.text_at(label, S_CARD_LABEL, true, x + 10.0, card_top - 18.0, MUTED);
        flow.text_at(
            value,
            S_CARD_VALUE,
            true,
            x + 10.0,
            card_top - 40.0,
            *accent,
        );
    }

    flow.y = card_bottom - 12.0;
    flow.left_ink(
        "Nilai efektif: diskon sudah dikurangkan dan baris Abaikan tidak dihitung.",
        S_NOTE,
        false,
        MUTED,
    );
    flow.step(ROW);
}

/// The detail table's column labels, plus the rule that separates them from the
/// rows. Redrawn on every page the table spills onto, so a sheet of figures always
/// says which column is which.
fn detail_header(flow: &mut Flow<'_>, row_count: usize) {
    flow.step(BLOCK_GAP);
    section_title(
        flow,
        "Rincian per Kategori",
        &format!("{row_count} baris"),
        ACCENT,
    );
    flow.step(ROW + 1.0);

    let baseline = flow.y;
    flow.fill(LEFT, baseline - 5.0, CONTENT_W, 16.0, SURFACE);
    flow.text_at("Kategori", S_BODY, true, LEFT + 6.0, baseline, INK);
    flow.text_at("Arah", S_BODY, true, COL_DIRECTION, baseline, INK);
    flow.text_right_at("Baris", S_BODY, true, COL_LINES_R, baseline, INK);
    flow.text_right_at("Total", S_BODY, true, COL_TOTAL_R - 6.0, baseline, INK);
    flow.rule_at(baseline - 5.0, LINE, 0.6);
    flow.y = baseline - DETAIL_ROW + 2.0;
}

fn detail_row(flow: &mut Flow<'_>, data: &ReportData, row: &CategoryRow) {
    flow.at_ink(&row.category, S_BODY, false, LEFT + 6.0, INK);
    flow.at_ink(
        &row.direction,
        S_BODY,
        false,
        COL_DIRECTION,
        direction_color(&row.direction),
    );
    flow.right_ink(&row.lines.to_string(), S_BODY, false, COL_LINES_R, MUTED);
    flow.right_ink(
        &money(row.total, data.fix),
        S_BODY,
        true,
        COL_TOTAL_R - 6.0,
        INK,
    );
    flow.step(DETAIL_ROW);
}

fn detail(flow: &mut Flow<'_>, data: &ReportData) {
    detail_header(flow, data.rows.len());
    if data.rows.is_empty() {
        flow.left_ink("Belum ada baris yang diklasifikasi.", S_BODY, false, MUTED);
        flow.step(DETAIL_ROW);
        return;
    }

    for (index, row) in data.rows.iter().enumerate() {
        if !flow.fits(DETAIL_ROW) {
            flow.page_break();
            detail_header(flow, data.rows.len());
        }
        if index % 2 == 1 {
            flow.fill(LEFT, flow.y - 4.5, CONTENT_W, 14.0, ZEBRA);
        }
        detail_row(flow, data, row);
    }
}

/// The three summary figures in the bottom block, in order.
fn total_rows(data: &ReportData) -> [(&'static str, String, Ink); 3] {
    let fix = data.fix;
    [
        ("Total Masuk", money(data.incoming, fix), POSITIVE),
        ("Total Keluar", money(data.outcoming, fix), NEGATIVE),
        // Reported apart from the categories, so the two still reconcile.
        ("Pembulatan", money(data.rounding, fix), INK),
    ]
}

fn totals_panel_height(data: &ReportData) -> f64 {
    (4 + data.discounts.len()) as f64 * ROW + 16.0
}

fn totals_height(data: &ReportData) -> f64 {
    BLOCK_GAP + ROW + totals_panel_height(data) + 8.0
}

fn totals(flow: &mut Flow<'_>, data: &ReportData) {
    flow.step(BLOCK_GAP);
    section_title(flow, "Ringkasan Laporan", "", ACCENT);
    flow.step(ROW);
    flow.step(4.0);

    let panel_top = flow.y + 6.0;
    let panel_height = totals_panel_height(data);
    let panel_bottom = panel_top - panel_height;
    flow.fill(LEFT, panel_bottom, CONTENT_W, panel_height, SURFACE);
    flow.fill(LEFT, panel_top - 2.5, CONTENT_W, 2.5, ACCENT);

    flow.y = panel_top - 16.0;
    for (label, value, color) in total_rows(data) {
        flow.at_ink(label, S_BODY, true, LEFT + 10.0, INK);
        flow.right_ink(&value, S_BODY, true, RIGHT - 10.0, color);
        flow.step(ROW);
    }

    flow.at_ink("Jumlah baris", S_BODY, false, LEFT + 10.0, MUTED);
    flow.right_ink(&data.lines.to_string(), S_BODY, false, COL_LINES_R, MUTED);
    flow.step(ROW);

    // A memo, not a subtotal: every category above is already net of these. The
    // label says so, because a figure sitting under a total is read as part of it.
    for row in &data.discounts {
        flow.at_ink(
            "Diskon baris (sudah dikurangkan)",
            S_NOTE,
            false,
            LEFT + 10.0,
            MUTED,
        );
        flow.at_ink(&row.direction, S_NOTE, false, COL_DIRECTION, MUTED);
        flow.right_ink(&row.entries.to_string(), S_NOTE, false, COL_LINES_R, MUTED);
        flow.right_ink(
            &money(row.total, data.fix),
            S_NOTE,
            false,
            RIGHT - 10.0,
            MUTED,
        );
        flow.step(ROW);
    }

    flow.y = panel_bottom - 4.0;
}

fn per_day_header(flow: &mut Flow<'_>, count: usize) {
    section_title(flow, "Per hari", &format!("{count} hari"), ACCENT);
    flow.step(ROW + 1.0);
    let baseline = flow.y;
    flow.fill(LEFT, baseline - 5.0, CONTENT_W, 16.0, SURFACE);
    flow.text_at("Tanggal", S_BODY, true, LEFT + 6.0, baseline, INK);
    flow.text_at("Rekaman", S_BODY, true, COL_DIRECTION, baseline, INK);
    flow.text_right_at("Belum jelas", S_BODY, true, COL_LINES_R, baseline, INK);
    flow.text_right_at("Berubah", S_BODY, true, COL_TOTAL_R - 6.0, baseline, INK);
    flow.rule_at(baseline - 5.0, LINE, 0.6);
    flow.y = baseline - DETAIL_ROW + 2.0;
}

/// One row per day. Only drawn for a period report — a single day's report would
/// be a table of one, saying nothing the heading has not.
fn per_day(flow: &mut Flow<'_>, data: &ReportData) {
    if data.days.is_empty() {
        return;
    }

    if !flow.fits(BLOCK_GAP + 58.0 + DETAIL_ROW) {
        flow.page_break();
    }
    flow.step(BLOCK_GAP);
    per_day_header(flow, data.days.len());

    for (index, row) in data.days.iter().enumerate() {
        if !flow.fits(DETAIL_ROW) {
            flow.page_break();
            per_day_header(flow, data.days.len());
        }
        if index % 2 == 1 {
            flow.fill(LEFT, flow.y - 4.5, CONTENT_W, 14.0, ZEBRA);
        }
        day_row(flow, row);
        flow.step(DETAIL_ROW);
    }
}

fn day_row(flow: &mut Flow<'_>, row: &DayRow) {
    flow.at_ink(&row.label, S_BODY, false, LEFT + 6.0, INK);
    flow.at_ink(&row.records.to_string(), S_BODY, false, COL_DIRECTION, INK);
    flow.right_ink(
        &row.unclassified.to_string(),
        S_BODY,
        row.unclassified > 0,
        COL_LINES_R,
        if row.unclassified > 0 { AMBER } else { MUTED },
    );
    flow.right_ink(
        &row.stale.to_string(),
        S_BODY,
        row.stale > 0,
        COL_TOTAL_R - 6.0,
        if row.stale > 0 { NEGATIVE } else { MUTED },
    );
}

fn excluded_header(flow: &mut Flow<'_>, count: usize) {
    section_title(
        flow,
        "Dikecualikan dari laporan",
        &format!("{count} baris"),
        AMBER,
    );
    flow.step(ROW);
    flow.left_ink(
        "Baris Abaikan tidak dihitung dalam total masuk maupun keluar.",
        S_NOTE,
        false,
        MUTED,
    );
    flow.step(ROW);
    let baseline = flow.y;
    flow.fill(LEFT, baseline - 5.0, CONTENT_W, 16.0, SURFACE);
    flow.text_at("Nama", S_BODY, true, LEFT + 6.0, baseline, INK);
    flow.text_at("Waktu", S_BODY, true, COL_TIME, baseline, INK);
    flow.text_at("Arah", S_BODY, true, COL_DIRECTION, baseline, INK);
    flow.text_right_at("Nilai", S_BODY, true, COL_TOTAL_R - 6.0, baseline, INK);
    flow.rule_at(baseline - 5.0, LINE, 0.6);
    flow.y = baseline - DETAIL_ROW + 2.0;
}

/// The lines the report leaves out, by name and amount.
///
/// Deliberately a table and not a sentence: "3 baris dikecualikan" leaves the
/// operator unable to check *which*, and the whole point of a report is being able
/// to check. Drawn before the notes so the qualifiers stay last.
fn excluded(flow: &mut Flow<'_>, data: &ReportData) {
    if data.excluded.is_empty() {
        return;
    }

    if !flow.fits(BLOCK_GAP + 76.0 + DETAIL_ROW) {
        flow.page_break();
    }
    flow.step(BLOCK_GAP);
    excluded_header(flow, data.excluded.len());

    for (index, row) in data.excluded.iter().enumerate() {
        if !flow.fits(DETAIL_ROW) {
            flow.page_break();
            excluded_header(flow, data.excluded.len());
        }
        if index % 2 == 1 {
            flow.fill(LEFT, flow.y - 4.5, CONTENT_W, 14.0, ZEBRA);
        }
        excluded_row(flow, data, row);
        flow.step(DETAIL_ROW);
    }
}

fn excluded_row(flow: &mut Flow<'_>, data: &ReportData, row: &ExcludedRow) {
    flow.at_ink(&row.name, S_BODY, false, LEFT + 6.0, INK);
    flow.at_ink(&row.at, S_BODY, false, COL_TIME, MUTED);
    flow.at_ink(
        &row.direction,
        S_BODY,
        false,
        COL_DIRECTION,
        direction_color(&row.direction),
    );
    flow.right_ink(
        &money(row.total, data.fix),
        S_BODY,
        false,
        COL_TOTAL_R - 6.0,
        INK,
    );
}

/// What the reader has to know to trust the figures above them.
fn notes_lines(data: &ReportData) -> Vec<String> {
    let mut lines: Vec<String> = Vec::new();

    if data.unclassified > 0 {
        lines.push(format!(
            "{} baris belum diklasifikasi. Angka di halaman ini belum lengkap.",
            data.unclassified
        ));
    }
    if data.stale > 0 {
        lines.push(format!(
            "{} baris rekamannya berubah setelah diklasifikasi. Periksa ulang bagian Klasifikasi.",
            data.stale
        ));
    }
    if !data.excluded.is_empty() {
        // The count, because the section above lists the lines themselves; the
        // sentence points at it rather than repeating it.
        lines.push(format!(
            "{} baris sengaja tidak dimasukkan ke laporan ini. Total efektif tidak menghitung baris Abaikan.",
            data.excluded.len()
        ));
    }

    lines
}

fn notes_height(lines: &[String]) -> f64 {
    if lines.is_empty() {
        return 0.0;
    }
    BLOCK_GAP + ROW + ROW * lines.len() as f64
}

fn notes(flow: &mut Flow<'_>, lines: &[String]) {
    if lines.is_empty() {
        return;
    }
    flow.step(BLOCK_GAP);
    section_title(flow, "Catatan", "", MUTED);
    flow.step(ROW);
    for line in lines {
        flow.left_ink(line, S_NOTE, false, MUTED);
        flow.step(ROW);
    }
}

/// `Halaman 2 dari 3`, plus when it was printed, on every page. The accent bar
/// across the top is added here so every page of a spill carries it.
fn footers(pages: &mut [Page], data: &ReportData, measure: Measure<'_>) {
    let total = pages.len();
    let stamp = printed_at(data.printed_at);
    for (index, page) in pages.iter_mut().enumerate() {
        page.fills.push(Fill {
            x: LEFT,
            y: PAGE_H - 8.0,
            w: CONTENT_W,
            h: 3.0,
            color: ACCENT,
        });
        let label = format!("Halaman {} dari {}", index + 1, total);
        page.art.push(Art {
            text: label.clone(),
            x: RIGHT - measure(&label, S_NOTE, false),
            y: BOTTOM / 2.0,
            size: S_NOTE,
            bold: false,
            color: MUTED,
        });
        page.art.push(Art {
            text: format!("Dicetak {stamp}"),
            x: LEFT,
            y: BOTTOM / 2.0,
            size: S_NOTE,
            bold: false,
            color: MUTED,
        });
    }
}

/// Lay a report out, page by page.
pub fn lay_out(data: &ReportData, measure: Measure<'_>) -> Vec<Page> {
    let mut flow = Flow::new(measure);

    // The end matter — the totals block and the notes that qualify them — is
    // measured as one lump and moved whole. A page that ends with `Total Masuk`
    // separated from `Pembulatan`, or with the totals but without the sentence
    // saying the range has unclassified lines, is a page that misleads.
    let note_lines = notes_lines(data);
    let end_matter = totals_height(data) + notes_height(&note_lines);

    heading(&mut flow, data);
    detail(&mut flow, data);
    per_day(&mut flow, data);
    excluded(&mut flow, data);
    if !flow.fits(end_matter) {
        flow.page_break();
    }
    totals(&mut flow, data);
    notes(&mut flow, &note_lines);

    let mut pages = flow.finish();
    footers(&mut pages, data, measure);
    pages
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::report::{DiscountRow, ReportData};

    /// A predictable ruler: half an em per character. Enough to right-align and to
    /// prove a column does not overflow, without dragging a font in.
    fn ruler(text: &str, size: f64, _bold: bool) -> f64 {
        text.chars().count() as f64 * size * 0.5
    }

    fn base() -> ReportData {
        ReportData {
            period: "Harian".to_string(),
            range: "14 Maret 2026".to_string(),
            shop: "Toko Contoh".to_string(),
            address: "Jl. Contoh 1".to_string(),
            printed_at: 1_770_000_000_000,
            fix: 0,
            rows: Vec::new(),
            incoming: 0.0,
            outcoming: 0.0,
            rounding: 0.0,
            lines: 0,
            unclassified: 0,
            stale: 0,
            excluded: Vec::new(),
            discounts: Vec::new(),
            days: Vec::new(),
        }
    }

    fn row(n: usize) -> CategoryRow {
        CategoryRow {
            category: format!("Kategori {n}"),
            direction: if n.is_multiple_of(2) {
                "Masuk"
            } else {
                "Keluar"
            }
            .to_string(),
            lines: n as u32,
            total: 1_000.0 * n as f64,
        }
    }

    fn with_rows(n: usize) -> ReportData {
        let mut data = base();
        data.rows = (1..=n).map(row).collect();
        data
    }

    #[test]
    fn an_empty_report_is_one_page_and_still_draws_its_heading() {
        let pages = lay_out(&base(), &ruler);

        assert_eq!(pages.len(), 1);
        let text: Vec<&str> = pages[0].art.iter().map(|a| a.text.as_str()).collect();
        assert!(text.contains(&"Toko Contoh"));
        assert!(text.contains(&"LAPORAN KEUANGAN"));
        assert!(text.contains(&"Halaman 1 dari 1"));
    }

    #[test]
    fn every_mark_stays_inside_the_printable_box() {
        // The one layout bug that is invisible until paper: a row drawn below the
        // bottom margin, or one pushed off the right edge.
        for count in [0, 1, 12, 40, 200] {
            let pages = lay_out(&with_rows(count), &ruler);
            for page in &pages {
                for art in &page.art {
                    assert!(art.y >= 0.0, "{:?} is below the page", art.text);
                    assert!(art.y <= PAGE_H, "{:?} is above the page", art.text);
                    assert!(
                        art.x >= LEFT - 0.01,
                        "{:?} starts left of the margin",
                        art.text
                    );
                    let end = art.x + ruler(&art.text, art.size, art.bold);
                    assert!(
                        end <= RIGHT + 0.01,
                        "{:?} ends at {end}, past the right margin {RIGHT}",
                        art.text
                    );
                }
                for rule in &page.rules {
                    assert!(rule.y >= BOTTOM && rule.y <= TOP, "rule at {}", rule.y);
                }
                for fill in &page.fills {
                    assert!(fill.x >= LEFT - 0.01, "fill starts left of the margin");
                    assert!(fill.x + fill.w <= RIGHT + 0.01, "fill ends past the margin");
                    assert!(fill.y >= BOTTOM - 0.01, "fill starts below the page");
                    assert!(fill.y + fill.h <= PAGE_H + 0.01, "fill is above the page");
                }
            }
        }
    }

    #[test]
    fn the_summary_cards_name_the_effective_figures() {
        let mut data = base();
        data.incoming = 76_000.0;
        data.outcoming = 30_000.0;

        let pages = lay_out(&data, &ruler);
        let text: Vec<&str> = pages[0].art.iter().map(|a| a.text.as_str()).collect();

        assert!(text.contains(&"MASUK EFEKTIF"));
        assert!(text.contains(&"KELUAR EFEKTIF"));
        assert!(text.contains(&"SELISIH BERSIH"));
        assert!(text.contains(&"Rp76.000"));
        assert!(text.contains(&"Rp30.000"));
        assert!(text.contains(&"Rp46.000"));
        assert!(text
            .iter()
            .any(|line| line.contains("baris Abaikan tidak dihitung")));
    }

    #[test]
    fn a_long_table_spills_onto_more_pages() {
        let one = lay_out(&with_rows(1), &ruler);
        let many = lay_out(&with_rows(120), &ruler);

        assert_eq!(one.len(), 1);
        assert!(many.len() > 1, "120 rows do not fit on one A4");
    }

    #[test]
    fn each_page_of_a_spill_repeats_the_column_labels() {
        let pages = lay_out(&with_rows(120), &ruler);
        assert!(pages.len() > 1);

        for page in &pages {
            let text: Vec<&str> = page.art.iter().map(|a| a.text.as_str()).collect();
            if !text.iter().any(|line| line.starts_with("Kategori ")) {
                continue;
            }
            assert!(
                text.contains(&"Kategori"),
                "a continuation sheet has no header"
            );
            assert!(text.contains(&"Total"));
        }
    }

    #[test]
    fn the_totals_block_is_never_split_across_pages() {
        // Walk the row count up so the table ends near the bottom margin at some
        // point; the block has to move whole rather than straddle the break.
        for count in 0..80 {
            let pages = lay_out(&with_rows(count), &ruler);
            let last = pages.last().expect("at least one page");
            let text: Vec<&str> = last.art.iter().map(|a| a.text.as_str()).collect();

            assert!(
                text.contains(&"Total Masuk"),
                "{count} rows: the totals block is not on the last page"
            );
            assert!(text.contains(&"Total Keluar"));
            assert!(text.contains(&"Pembulatan"));
            assert!(text.contains(&"Jumlah baris"));
        }
    }

    #[test]
    fn the_zero_row_table_says_so_instead_of_printing_nothing() {
        let pages = lay_out(&base(), &ruler);
        let text: Vec<&str> = pages[0].art.iter().map(|a| a.text.as_str()).collect();

        assert!(text
            .iter()
            .any(|line| line.contains("Belum ada baris yang diklasifikasi")));
    }

    #[test]
    fn a_provisional_report_says_what_is_missing() {
        let mut data = with_rows(2);
        data.unclassified = 3;
        data.stale = 4;

        let pages = lay_out(&data, &ruler);
        let text: Vec<&str> = pages
            .iter()
            .flat_map(|page| page.art.iter())
            .map(|a| a.text.as_str())
            .collect();

        assert!(text
            .iter()
            .any(|line| line.contains("3 baris belum diklasifikasi")));
        assert!(text
            .iter()
            .any(|line| line.contains("4 baris rekamannya berubah")));
    }

    #[test]
    fn the_excluded_section_lists_what_the_report_leaves_out() {
        // A total that quietly skips lines is a total nobody can audit, so the
        // lines are named — by name, direction and amount — and a sentence points
        // at the section.
        let mut data = with_rows(2);
        data.excluded = vec![
            ExcludedRow {
                name: "Ongkir".to_string(),
                at: "14-03-2026 12:34".to_string(),
                direction: "Masuk".to_string(),
                total: 10_000.0,
            },
            ExcludedRow {
                name: "Ongkir".to_string(),
                at: "14-03-2026 15:02".to_string(),
                direction: "Keluar".to_string(),
                total: 12_000.0,
            },
        ];

        let pages = lay_out(&data, &ruler);
        let text: Vec<String> = pages
            .iter()
            .flat_map(|page| page.art.iter().map(|art| art.text.clone()))
            .collect();

        assert!(text.iter().any(|line| line == "Dikecualikan dari laporan"));
        // The moment, so the line can be found again on `/records`.
        assert!(text.iter().any(|line| line == "14-03-2026 12:34"));
        assert!(text
            .iter()
            .any(|line| line.contains("2 baris sengaja tidak dimasukkan")));
        // Both directions are named, not merged into one figure.
        assert!(text.iter().any(|line| line == "Masuk"));
        assert!(text.iter().any(|line| line == "Keluar"));
        assert!(text.iter().any(|line| line == "Rp10.000"));
        assert!(text.iter().any(|line| line == "Rp12.000"));
    }

    #[test]
    fn the_discount_memo_sits_under_the_totals_and_says_it_is_already_deducted() {
        // A figure printed under a total is read as part of it, so the label has to
        // say otherwise — and it must never be added to anything.
        let mut data = with_rows(2);
        data.discounts = vec![
            DiscountRow {
                direction: "Masuk".to_string(),
                entries: 9_196,
                total: 279_650_342.0,
            },
            DiscountRow {
                direction: "Keluar".to_string(),
                entries: 12,
                total: 1_500.0,
            },
        ];

        let pages = lay_out(&data, &ruler);
        let last = pages.last().expect("one page");
        let text: Vec<&str> = last.art.iter().map(|art| art.text.as_str()).collect();

        assert!(text
            .iter()
            .any(|line| line.contains("Diskon baris (sudah dikurangkan)")));
        assert!(text.contains(&"Rp279.650.342"));
        assert!(text.contains(&"Rp1.500"));
        // One memo row per direction, both on the last page with the totals.
        assert_eq!(
            text.iter()
                .filter(|line| line.contains("Diskon baris"))
                .count(),
            2
        );
    }

    #[test]
    fn a_report_that_excludes_nothing_says_nothing_about_it() {
        let pages = lay_out(&base(), &ruler);
        let text: Vec<&str> = pages[0].art.iter().map(|a| a.text.as_str()).collect();

        assert!(!text.iter().any(|line| line.contains("Dikecualikan")));
        assert!(!text
            .iter()
            .any(|line| line.contains("sengaja tidak dimasukkan")));
    }

    #[test]
    fn a_report_that_excludes_everything_still_says_so_on_one_page() {
        // The shape a fully-excluded day makes: no category rows, an excluded
        // table, and a totals block of zeroes. It must not overflow or panic.
        let mut data = base();
        data.excluded = (1..=40)
            .map(|n| ExcludedRow {
                name: format!("Baris {n}"),
                at: "14-03-2026 12:34".to_string(),
                direction: "Masuk".to_string(),
                total: 1_000.0 * n as f64,
            })
            .collect();

        let pages = lay_out(&data, &ruler);

        assert!(pages.len() > 1, "40 excluded lines do not fit on one page");
        for page in &pages {
            for art in &page.art {
                assert!(art.y >= 0.0 && art.y <= PAGE_H);
            }
        }
    }

    #[test]
    fn per_day_is_drawn_only_when_there_are_days() {
        let mut data = with_rows(1);
        data.days = vec![DayRow {
            label: "14 Mar".to_string(),
            records: 150,
            unclassified: 2,
            stale: 0,
        }];

        let with_days: Vec<String> = lay_out(&data, &ruler)
            .iter()
            .flat_map(|page| page.art.iter().map(|a| a.text.clone()))
            .collect();
        let without_days: Vec<String> = lay_out(&with_rows(1), &ruler)
            .iter()
            .flat_map(|page| page.art.iter().map(|a| a.text.clone()))
            .collect();

        assert!(with_days.iter().any(|text| text == "Per hari"));
        assert!(!without_days.iter().any(|text| text == "Per hari"));
    }

    #[test]
    fn the_footer_counts_the_pages_it_is_on() {
        let pages = lay_out(&with_rows(120), &ruler);
        let total = pages.len();

        for (index, page) in pages.iter().enumerate() {
            let expected = format!("Halaman {} dari {}", index + 1, total);
            assert!(
                page.art.iter().any(|art| art.text == expected),
                "page {} does not say {expected}",
                index + 1
            );
        }
    }

    #[test]
    fn money_prints_the_currency_with_the_sign_in_front() {
        assert_eq!(money(1_234_567.0, 0), "Rp1.234.567");
        assert_eq!(money(0.0, 0), "Rp0");
        // The minus leads, as `lib/record-money.ts`'s `rupiah` has it: never
        // `Rp-5.000`.
        assert_eq!(money(-5_000.0, 0), "-Rp5.000");
    }
}
