// Follow the visible Menu control before using a collapsed header in UI regressions.
exports.openHeader=async page=>{
 const toggle=page.locator('#topCollapseBtn');
 if(await toggle.isVisible()&&await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
};

exports.revealSurveyTool=async (page,selector)=>{
 const tool=page.locator(selector);
 if(!await tool.isVisible())await page.locator('#surveyMoreBtn').click();
 return tool;
};
