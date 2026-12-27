import { describe, expect, it } from "vitest";
import { cellCss, contrast, inkOn, withFill } from "./styles";

describe("text on a coloured cell", () => {
  it("turns white on dark fills and black on light ones", () => {
    for (const dark of ["#980000", "#FF0000", "#CC0000", "#3C78D8", "#9900FF", "#000000"]) expect(inkOn(dark)).toBe("#FFFFFF");
    for (const light of ["#FFFF00", "#00FF00", "#00FFFF", "#F4CCCC", "#FFFFFF", "#FF9900"]) expect(inkOn(light)).toBe("#111111");
    for (const fill of ["#980000", "#FF0000", "#999999", "#6AA84F", "#E69138", "#4A86E8"]) expect(contrast(inkOn(fill), fill)).toBeGreaterThan(3);
  });

  it("saves the text colour with the fill, and takes it away with it", () => {
    const red = withFill({ b: true }, "#980000");
    expect(red).toEqual({ b: true, fill: "#980000", color: "#FFFFFF" });
    expect(withFill(red, "#FFFF00")).toEqual({ b: true, fill: "#FFFF00", color: undefined });
    expect(withFill(red, undefined)).toEqual({ b: true, fill: undefined, color: undefined });
    expect(withFill(undefined, "#FFFF00").color).toBeUndefined();
  });

  it("keeps a colour chosen by hand while it can be read", () => {
    expect(withFill({ color: "#1155CC" }, "#FFFF00").color).toBe("#1155CC");
    expect(withFill({ color: "#1155CC" }, "#980000").color).toBe("#FFFFFF");
    expect(withFill({ color: "#1155CC", fill: "#FFFF00" }, undefined).color).toBe("#1155CC");
  });

  it("shows a rule's grey text on a red row in white, and leaves a pair from one place alone", () => {
    expect(cellCss({ fill: "#E32400" }, { s: true, color: "#808080" }).color).toBe("#FFFFFF");
    expect(cellCss({ fill: "#980000", color: "#000000" }).color).toBe("#FFFFFF");
    expect(cellCss(undefined, { fill: "#FFC7CE", color: "#9C0006" }).color).toBe("#9C0006");
    expect(cellCss({ fill: "#FFFFFF", color: "#FEFEFE" }).color).toBe("#FEFEFE");
  });
});
