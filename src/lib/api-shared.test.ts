import assert from "node:assert/strict"
import test from "node:test"
import { parseLimit } from "./api-shared"

const limit = (qs: string) => parseLimit(new URLSearchParams(qs), 50, 200)

test("parseLimit siempre devuelve un entero valido para LIMIT", () => {
  assert.equal(limit(""), 50)
  assert.equal(limit("limit=20"), 20)
  assert.equal(limit("limit=9999"), 200)
  assert.equal(limit("limit=abc"), 50)
  assert.equal(limit("limit=-5"), 50)
  assert.equal(limit("limit=0"), 50)
  assert.equal(limit("limit=10;DROP"), 10)
})
