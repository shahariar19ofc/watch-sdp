import assert from "node:assert/strict";

export async function checkWatchTools(browser, origin, credentials) {
  const shopper = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const friend = await browser.newPage();
  const staff = await browser.newPage();
  try {
    await shopper.goto(origin + "/fit-studio?a=meridian-automatic&b=arc-rectangle");
    await shopper.getByText("12 mm", { exact: true }).waitFor();
    assert.ok(await shopper.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shopper.emulateMedia({ media: "print" });
    const width = await shopper.locator(".print-reference").evaluate(el => el.getBoundingClientRect().width);
    assert.ok(Math.abs(width * 25.4 / 96 - 50) < 0.1);
    const rectangle = await shopper.locator(".paper-case").nth(1).boundingBox();
    assert.ok(Math.abs(rectangle.width * 25.4 / 96 - 28) < 0.1);
    assert.ok(Math.abs(rectangle.height * 25.4 / 96 - 36) < 0.1);
    await shopper.emulateMedia({ media: "screen" });
    const first = shopper.locator(".fit-model").first();
    await first.getByRole("button", { name: "Request measurement" }).first().click();
    await first.getByText("Requested", { exact: true }).waitFor();
    const [,email,password] = credentials.split("\n").find(l => l.startsWith("super-admin  |")).split("  |  ");
    await staff.goto(origin + "/login");
    await staff.getByLabel("Email", { exact:true }).fill(email);
    await staff.getByLabel("Password", { exact:true }).fill(password);
    await staff.getByRole("button", { name:"Sign in",exact:true }).click();
    await staff.waitForURL("**/super-admin");
    await staff.getByRole("link", { name:"Measurement Desk",exact:true }).click();
    const request=staff.locator(".tool-desk article").filter({hasText:"Meridian Automatic"}).filter({hasText:"Lug-to-lug length"});
    await request.getByText("1 request", {exact:true}).waitFor();
    await request.getByLabel("Measured value (mm)").fill("44.3");
    await request.getByRole("button",{name:"Publish"}).click();
    await request.getByText("0 requests").waitFor();
    await shopper.reload();
    await first.getByText("44.3 mm").waitFor();
    await staff.getByRole("link",{name:"Order follow-ups",exact:true}).click();
    await staff.getByRole("heading",{name:"Order follow-ups",exact:true}).waitFor();
    await shopper.goto(origin+"/gift-vote");
    await shopper.getByRole("button",{name:"Select watch",exact:true}).first().click();
    await shopper.getByRole("button",{name:"Select watch",exact:true}).first().click();
    await shopper.getByRole("button",{name:"Create gift shortlist"}).click();
    await shopper.getByRole("heading",{name:"Your shortlist results"}).waitFor();
    await friend.goto(shopper.url());
    assert.ok(!(await friend.locator("main").innerText()).includes("৳"));
    await friend.getByRole("button",{name:"Pick this watch"}).first().click();
    await friend.getByRole("button",{name:"Your pick"}).waitFor();
    await shopper.reload();
    await shopper.getByText("Top pick",{exact:false}).waitFor();
    await shopper.goto(origin+"/product/meridian-automatic");
    await shopper.getByRole("button",{name:"Save to wishlist"}).click();
    await shopper.getByText("Saved to wishlist.",{exact:true}).waitFor();
    await shopper.goto(origin+"/wishlist");
    await shopper.getByRole("heading",{name:"Since you saved it"}).waitFor();
    await shopper.getByText("Same price",{exact:true}).waitFor();
  } finally {
    await Promise.all([shopper.close(),friend.close(),staff.close()]);
  }
}
