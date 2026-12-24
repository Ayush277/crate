import { describe, expect, it } from "vitest";
import { isShortNumber, saysNothing, suggestName } from "./names";

const sheet = (rows: string[][], tab = "Sheet1", name = "94856.xlsx") => suggestName({ name, formatId: "xlsx" }, [[tab, ...rows.map((r) => r.join("\t"))].join("\n")]);
const pdf = (...lines: string[]) => suggestName({ name: "94856.pdf", formatId: "pdf" }, [lines.join("\n")]);

describe("names that say nothing", () => {
  it.each(["94856.xlsx", "document (3).pdf", "IMG_2034.jpg", "WhatsApp Image 2024-03-12 at 10.22.33 PM.jpeg", "Book1.xlsx", "scan0001.pdf", "3f2a9c1e-77b0-4c1d-9a55-0e2f6a1b8c3d.pdf", "XKJDHW8732.pdf"])("%s", (n) => expect(saysNothing(n)).toBe(true));
  it.each(["Rent agreement.pdf", "Q3 2024.xlsx", "2024-03-12.md", "2024.xlsx", "TCS_2024.pdf", "CV.pdf", "किराया.pdf", "Invoice 94856.pdf"])("%s says something", (n) => expect(saysNothing(n)).toBe(false));
  it("knows a number that may be an order", () => {
    expect(isShortNumber("02.pdf")).toBe(true);
    expect(isShortNumber("94856.pdf")).toBe(false);
  });
});

describe("sheets", () => {
  const people = [["S.No", "Name", "Roll No", "Branch"], ["1", "Asha Rao", "21", "CSE"], ["2", "Ravi Jain", "22", "ECE"]];
  it("uses the title above the columns", () => expect(sheet([["SHORTLISTED STUDENTS FOR TCS"], ...people])).toMatchObject({ base: "Shortlisted Students for TCS", sure: true }));
  it("adds the company to a short title", () => expect(sheet([["Infosys Limited"], ["Shortlisted Candidates"], ...people])?.base).toBe("Shortlisted candidates - Infosys"));
  it("goes by the columns when nothing else says", () => expect(sheet(people)).toMatchObject({ base: "Student list", sure: true }));
  it("adds the sheet's own name", () => expect(sheet(people, "CSE Final Year")?.base).toBe("Student list - CSE Final Year"));
  it("isn't misled by one row", () => expect(sheet([["Date", "Category", "Amount"], ["1/2/2024", "Internet bill", "500"], ["2/2/2024", "Food", "90"]])?.base).toBe("Expenses"));
  it("reads commas in CSV", () => expect(suggestName({ name: "1234567.csv", formatId: "csv" }, ["Order ID,Item,Total\n1,Pen,20\n"])?.base).toBe("Orders"));
});

describe("documents", () => {
  it("names a rental agreement", () =>
    expect(pdf("RENTAL AGREEMENT", "This agreement is made on 12 March 2024 between the landlord and the tenant.", "The monthly rent is 12,000 and the security deposit 50,000.")).toMatchObject({ base: "Rental agreement - March 2024", sure: true }));
  it("tells invoices apart", () => expect(pdf("Acme Traders Pvt Ltd", "TAX INVOICE", "Invoice No: INV-204", "GSTIN 29ABCDE", "Subtotal 400", "CGST 36")?.base).toBe("Invoice - Acme Traders - INV-204"));
  it("knows a CV without the word", () =>
    expect(pdf("ASHA RAO", "asha@example.com", "Objective", "Education", "Skills", "Experience", "Projects", "Certifications")).toMatchObject({ base: "Resume - Asha Rao", sure: true }));
  it("uses a report's title", () => expect(pdf("Smart Irrigation with Soil Sensors", "A project report submitted by", "Asha Rao")?.base).toBe("Smart Irrigation with Soil Sensors"));
  it("leaves out a birthday", () => expect(pdf("Grade Card", "Name: Asha Rao", "DOB: 12/05/2003", "Semester 4 CGPA 8.1", "June 2024")?.base).toBe("Marksheet - Asha Rao - June 2024"));
  it("says nothing when there's nothing to go on", () => expect(pdf("12", "34")).toBeNull());
  it("leaves code alone", () => expect(suggestName({ name: "94856.json", formatId: "json" }, ["Rental agreement"])).toBeNull());
});
