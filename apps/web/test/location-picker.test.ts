import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { ZoneCoverageSelector } from "@/components/dashboard/zone-coverage-selector"
import { LocationPicker } from "@/components/location/location-picker"

test("LocationPicker and ZoneCoverageSelector render EN/KM Cambodia divisions cleanly", () => {
  const pickerHtml = renderToStaticMarkup(
    React.createElement(LocationPicker, {
      value: {
        provinceCode: "12",
        districtCode: "1201",
        communeCode: null,
        street: "St 306",
        coordinates: { lat: 11.5564, lng: 104.9282 },
      },
      onChange: () => {},
      locale: "en",
      showDistrict: true,
      showCommune: true,
      showStreet: true,
      showCoordinates: true,
    })
  )

  assert.match(pickerHtml, /Province \/ Capital/)
  assert.match(pickerHtml, /Phnom Penh/)
  assert.match(pickerHtml, /Chamkar Mon/)
  assert.match(pickerHtml, /11\.556400, 104\.928200/)

  const coverageHtml = renderToStaticMarkup(
    React.createElement(ZoneCoverageSelector, {
      provinceCodes: ["12"],
      districtCodes: ["1201"],
      communeCodes: [],
      onChange: () => {},
      locale: "km",
    })
  )
  assert.match(coverageHtml, /រាជធានីភ្នំពេញ|ភ្នំពេញ/)
  assert.match(coverageHtml, /ចំការមន/)
})
