const request='你帮模拟创作一份完整会议纪要，要求有文字记录、柱形图、桑基图、流程图';
const draft={
 title:'创作工作台下阶段试点会议纪要',
 time:'2026年12月10日 09时30分（模拟）',
 attendees:['产品负责人','开发负责人','QA 代表'],
 topics:[
  {subject:'试点范围',discussion:'保留模板、导图、图表三条常用路线，先在小范围走通。',decision:'使用匿名测试材料，不纳入正式业务数据。'},
  {subject:'验收与反馈',discussion:'梳理正式发布前的体验问题和质量门槛，明确优先级。',decision:'完成复验后提交试点评审，阻断项必须有结论。'},
 ],
 actions:[
  {task:'整理图表和素材样例，提交试点文档。',owner:'产品负责人',due:'12月12日前'},
  {task:'修复已知交互问题，验证保存重开。',owner:'开发负责人',due:'12月14日前'},
  {task:'用两种窗口尺寸走通演示脚本。',owner:'QA 代表',due:'12月15日前'},
 ],
 allocation:[
  {team:'产品',deliverable:'样例与说明',hours:12},
  {team:'开发',deliverable:'编辑修正',hours:24},
  {team:'质量',deliverable:'试点验收',hours:16},
 ],
 steps:['确认需求','准备样例','原型验证','修复并复测','试点评审'],
};
module.exports={request,draft};
