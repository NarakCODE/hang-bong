import type { CommuneDivision } from "../../types.js"

export async function importProvinceCommunes(
  provinceCode: string
): Promise<readonly CommuneDivision[]> {
  switch (provinceCode) {
    case "01":
      return (await import("./01.js")).COMMUNES
    case "02":
      return (await import("./02.js")).COMMUNES
    case "03":
      return (await import("./03.js")).COMMUNES
    case "04":
      return (await import("./04.js")).COMMUNES
    case "05":
      return (await import("./05.js")).COMMUNES
    case "06":
      return (await import("./06.js")).COMMUNES
    case "07":
      return (await import("./07.js")).COMMUNES
    case "08":
      return (await import("./08.js")).COMMUNES
    case "09":
      return (await import("./09.js")).COMMUNES
    case "10":
      return (await import("./10.js")).COMMUNES
    case "11":
      return (await import("./11.js")).COMMUNES
    case "12":
      return (await import("./12.js")).COMMUNES
    case "13":
      return (await import("./13.js")).COMMUNES
    case "14":
      return (await import("./14.js")).COMMUNES
    case "15":
      return (await import("./15.js")).COMMUNES
    case "16":
      return (await import("./16.js")).COMMUNES
    case "17":
      return (await import("./17.js")).COMMUNES
    case "18":
      return (await import("./18.js")).COMMUNES
    case "19":
      return (await import("./19.js")).COMMUNES
    case "20":
      return (await import("./20.js")).COMMUNES
    case "21":
      return (await import("./21.js")).COMMUNES
    case "22":
      return (await import("./22.js")).COMMUNES
    case "23":
      return (await import("./23.js")).COMMUNES
    case "24":
      return (await import("./24.js")).COMMUNES
    case "25":
      return (await import("./25.js")).COMMUNES
    default:
      return []
  }
}
