"""Generate downloadable PDF of @test.com demo accounts."""

from pathlib import Path

from fpdf import FPDF

OUT = Path(__file__).resolve().parents[1] / "apps" / "hub" / "public" / "demo-test-accounts.pdf"
OUT.parent.mkdir(parents=True, exist_ok=True)


class PDF(FPDF):
    def header(self):
        self.set_font("Helvetica", "B", 14)
        self.cell(0, 8, "Madrasti demo test accounts", new_x="LMARGIN", new_y="NEXT")
        self.set_font("Helvetica", "", 10)
        self.set_text_color(80, 80, 80)
        self.cell(0, 6, "Password for ALL accounts: Password123!", new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(0, 0, 0)
        self.ln(2)

    def footer(self):
        self.set_y(-12)
        self.set_font("Helvetica", "I", 8)
        self.set_text_color(120, 120, 120)
        self.cell(0, 8, f"Page {self.page_no()}/{{nb}}  |  emails @test.com", align="C")

    def section(self, title: str):
        self.ln(3)
        self.set_font("Helvetica", "B", 12)
        self.set_fill_color(20, 90, 90)
        self.set_text_color(255, 255, 255)
        self.cell(0, 8, f"  {title}", new_x="LMARGIN", new_y="NEXT", fill=True)
        self.set_text_color(0, 0, 0)
        self.ln(1)

    def sub(self, title: str):
        self.set_font("Helvetica", "B", 10)
        self.set_text_color(20, 90, 90)
        self.cell(0, 6, title, new_x="LMARGIN", new_y="NEXT")
        self.set_text_color(0, 0, 0)

    def table(self, headers, rows, widths):
        self.set_font("Helvetica", "B", 8)
        self.set_fill_color(230, 240, 240)
        for h, w in zip(headers, widths):
            self.cell(w, 6, h, border=1, fill=True)
        self.ln()
        self.set_font("Helvetica", "", 8)
        fill = False
        for row in rows:
            self.set_fill_color(248, 250, 250)
            for cell, w in zip(row, widths):
                self.cell(w, 6, str(cell)[:55], border=1, fill=fill)
            self.ln()
            fill = not fill
        self.ln(1)


def main() -> None:
    pdf = PDF(orientation="P", unit="mm", format="A4")
    pdf.alias_nb_pages()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    pdf.section("School 1 - Noor Test Academy (slug: test-noor)")
    pdf.sub("Staff")
    pdf.table(
        ["Email", "Role", "Name", "Notes"],
        [
            ["admin1@test.com", "School admin", "Khadija Malik", "Head"],
            ["acct1@test.com", "Accountant", "Omar Finance", ""],
            ["t1a@test.com", "Teacher", "Hamza Teacher", "Year 3A"],
            ["t1b@test.com", "Teacher", "Aisha Teacher", "Year 4B"],
            ["a1a@test.com", "Assistant", "Layla Assist", "Linked to t1a / Year 3A"],
            ["a1b@test.com", "Assistant", "Yusuf Assist", "Linked to t1b / Year 4B"],
        ],
        [48, 28, 42, 62],
    )
    pdf.sub("Classes")
    pdf.table(
        ["Class", "Teacher", "Assistant", "Students (5)"],
        [
            ["Year 3A", "Hamza (t1a)", "Layla (a1a)", "Yusuf, Maryam, Adam, Hana, Zayd"],
            ["Year 4B", "Aisha (t1b)", "Yusuf (a1b)", "Layla, Idris, Sara, Noah, Amina"],
        ],
        [28, 35, 35, 82],
    )
    pdf.sub("Parents at Noor")
    pdf.table(
        ["Email", "Kids at Noor", "Pattern"],
        [
            ["p1@test.com", "Yusuf Solo (3A)", "1 child (+ also on tutor1)"],
            ["p2@test.com", "Maryam (3A) + Layla (4B)", "2 kids, both classes"],
            ["p3@test.com", "Adam Cross (3A)", "also Rayyan at Huda"],
            ["p4@test.com", "Hana (3A) + Idris (4B)", "also 2 kids at Huda"],
            ["p5@test.com", "Zayd One (3A)", "1 child"],
            ["p6@test.com", "Sara One (4B)", "1 child"],
            ["p7@test.com", "Noah One (4B)", "1 child"],
            ["p8@test.com", "Amina One (4B)", "1 child"],
        ],
        [40, 70, 70],
    )

    pdf.section("School 2 - Huda Test School (slug: test-huda)")
    pdf.sub("Staff")
    pdf.table(
        ["Email", "Role", "Name", "Notes"],
        [
            ["admin2@test.com", "School admin", "Bilal Head", "Head"],
            ["acct2@test.com", "Accountant", "Nadia Accounts", ""],
            ["t2a@test.com", "Teacher", "Ibrahim Teacher", "Year 5A"],
            ["t2b@test.com", "Teacher", "Fatima Teacher", "Year 6B"],
            ["a2a@test.com", "Assistant", "Sara Assist", "Linked to t2a / Year 5A"],
            ["a2b@test.com", "Assistant", "Adam Assist", "Linked to t2b / Year 6B"],
        ],
        [48, 28, 42, 62],
    )
    pdf.sub("Classes")
    pdf.table(
        ["Class", "Teacher", "Assistant", "Students (5)"],
        [
            ["Year 5A", "Ibrahim (t2a)", "Sara (a2a)", "Rayyan, Inaya, Musa, Rania, Harun"],
            ["Year 6B", "Fatima (t2b)", "Adam (a2b)", "Sofia, Isa, Noor, Khalid, Huda"],
        ],
        [28, 35, 35, 82],
    )
    pdf.sub("Parents at Huda")
    pdf.table(
        ["Email", "Kids at Huda", "Pattern"],
        [
            ["p3@test.com", "Rayyan Cross (5A)", "also Adam at Noor"],
            ["p4@test.com", "Inaya (5A) + Sofia (6B)", "also 2 kids at Noor"],
            ["p9@test.com", "Musa One (5A)", "1 child"],
            ["p10@test.com", "Rania One (5A)", "1 child"],
            ["p11@test.com", "Harun One (5A)", "1 child"],
            ["p12@test.com", "Isa One (6B)", "1 child"],
            ["p13@test.com", "Noor One (6B)", "1 child"],
            ["p14@test.com", "Khalid One (6B)", "1 child"],
            ["p15@test.com", "Huda One (6B)", "1 child"],
        ],
        [40, 70, 70],
    )

    pdf.add_page()
    pdf.section("Private tutors")
    pdf.sub("Tutor accounts")
    pdf.table(
        ["Email", "Name", "Students"],
        [
            ["tutor1@test.com", "Karim Private", "Yusuf Solo (also Noor 3A), Ali, Bilal"],
            ["tutor2@test.com", "Sarah Private", "Omar, Fatima, Zainab (pending)"],
        ],
        [48, 40, 92],
    )
    pdf.sub("Tutor-only parents")
    pdf.table(
        ["Email", "Child", "Tutor"],
        [
            ["pt1@test.com", "Ali Private", "tutor1"],
            ["pt2@test.com", "Bilal Private", "tutor1"],
            ["pt3@test.com", "Omar Tajweed", "tutor2"],
            ["pt4@test.com", "Fatima Tajweed", "tutor2"],
            ["pt5@test.com", "Zainab Tajweed", "tutor2"],
        ],
        [48, 60, 72],
    )

    pdf.section("Quick test picks")
    pdf.set_font("Helvetica", "", 10)
    for line in [
        "School admin Noor: admin1@test.com",
        "School admin Huda: admin2@test.com",
        "Parent school + tutor: p1@test.com",
        "Parent both schools: p3@test.com or p4@test.com",
        "Password for ALL: Password123!",
    ]:
        pdf.cell(0, 6, f"- {line}", new_x="LMARGIN", new_y="NEXT")

    pdf.output(str(OUT))
    print(OUT)
    print("bytes", OUT.stat().st_size)


if __name__ == "__main__":
    main()
