// Interface strings only. Job and company data retain their source spelling.
(()=>{
const pairs=`Chart methods|图表口径
Read job description|查看职位描述
More role actions|更多职位操作
More actions|更多操作
Original post|原帖
Privacy|隐私
Help|帮助
Close sign-in|关闭登录
Listings are grouped by posting or repost date. Only confirmed reposts are labelled. Age uses the first recorded date.|职位按发布或重发日期分组，仅标注明确确认的重发，职位天数从首次收录日起算。
Some roles include earlier listings with the same institution, title and region. Similar records may represent different vacancies.|部分职位含同一机构、职位名和地区的往期记录，相似记录可能对应不同空缺。
View your applications in My Jobs › Journey.|在我的求职 › 申请历程查看。
Find and review roles|查找与查看职位
Totals cover roles still marked active and the organizations listing them. Listing age is measured from the first recorded date. Last Updated shows the most recent successful data update (UTC+8).|总数包括仍标为有效的职位及发布这些职位的机构。职位天数从首次收录日算起。最后更新显示最近一次成功更新数据的时间（UTC+8）。
Each bar counts roles first recorded that day. Reposts do not add to the count. Closed listings still count if their records are retained; removing records can revise past totals.|每根柱表示当天首次收录的职位。重发不重复计入。已关闭但仍保留记录的职位继续计入；移除记录可能改变历史数字。
Larger bubbles represent more active roles. The axes show average and median days since first recorded; reposting does not reset listing age. If a bubble moves to avoid overlap, a line points to its plotted position. Select an institution to see its roles, or switch to the table.|气泡越大，有效职位越多。横轴和纵轴分别为自首次收录起的平均和中位天数，重发不重新计时。若为避免重叠而挪动气泡，细线指向其实际位置。可选中机构查看其职位，也可切换到表格。
Search job titles, organizations or cities. Job descriptions are not searched. The list groups roles by the date we recorded the listing or its repost. Listing age and the date filter use the first recorded date.|可按职位名称、机构或城市搜索，不搜索职位描述全文。列表按职位或重发的收录日期分组；职位天数和日期筛选以首次收录日为准。
English exclusions match whole words: intern does not hide international. Use intern* for a prefix. Chinese matches within a phrase.|英文默认按整词屏蔽，intern 不会屏蔽 international；intern* 才按前缀屏蔽。中文按连续字词匹配。
Original post ↗|原帖 ↗
Latest record|最新记录
Closed on|关闭日期
Role history|职位历史
Role analysis|职位解读
Saved roles, hidden organizations, excluded keywords, read status and application history are stored in your site account and synced across devices signed into that account. Saved searches, in-site alerts, followed firms, external applications and notes also sync. Alerts are in-site only. Avoid sensitive details in notes. Existing local records are imported once into the first account that uses sync. Accounts stay separate. Your browser automatically syncs pending changes when it reconnects. Theme and display density stay on this device.|收藏、屏蔽机构、屏蔽词、已读状态和申请记录保存在网站账号中，并在登录同一账号的设备之间同步。保存的搜索、站内提醒、关注机构、站外申请和跟进备注也会随账号同步。提醒仅在站内展示，不发送邮件。请勿在备注中填写敏感信息。当前浏览器的既有记录只会迁入首次使用同步的账号。不同账号的记录分开保存。网络恢复后，浏览器会自动补传待同步的更改。主题和显示密度只保存在本机。
When you request a role analysis, the site sends the job description and relevant context to Google Gemini after filtering contact details. Google may use content submitted to free services to improve its products. Saved roles, applications and account information are not sent. Analysis of the same role can be reused across accounts for up to 90 days.|使用职位解读时，网站会把过滤联系方式后的职位描述和相关背景提交给 Google Gemini。免费服务可能用这些内容改进产品。收藏、申请记录和账号信息不会提交。同一职位的解读结果可跨账号复用，缓存最长有效期为 90 天。
Signing out ends your current session. To request deletion of your account and related data, contact the site administrator through Feedback. Messages are public. Do not post your email address, account details or other personal information. Google’s privacy policy applies to Google sign-in.|退出登录会结束当前会话。如需删除账号及相关数据，可通过网站留言板联系管理员。留言是公开的，请勿填写邮箱、账号资料或其他个人信息。通过 Google 登录时，适用 Google 的隐私政策。
Privacy policy|隐私政策
Use another Google account|换用其他 Google 账号
You are already signed in.|你已登录。
Search jobs|搜索职位
Cancel|取消
Listings with the same title|同名职位记录
Welcome back|欢迎回来
Signed in as|当前登录账号：
Not redirected? Please try again.|未跳转到 Google？请重试。
Please try connecting again.|请重试连接。
About · Next Journey|关于 · Next Journey
Sign in · Next Journey|登录 · Next Journey
Privacy policy · Next Journey|隐私政策 · Next Journey
Next Journey home|Next Journey 首页
Page navigation|页面导航
Data at a glance|数据概览
Guide contents|本页目录
Jump to section|跳转到章节
Footer navigation|页脚导航
CN active roles by city|中国大陆各城市有效职位
CN city map. Circle area represents the number of active roles linked to each city.|中国大陆城市招聘地图。圆的面积代表各城市涉及的有效职位数。
Active roles by prefecture-level city. A role tied to multiple cities is counted in each.|按地级市统计有效职位；跨城职位分别计入所涉及的城市。
Cities ranked by role count|按涉及职位数排列的城市
Top 30 by market|前 30 家机构按市场筛选
Top 30 institutions by active roles. Axes show average and median listing age.|有效职位数前 30 家机构；横轴为平均在招天数，纵轴为中位在招天数。
Column colours by market|柱形颜色对应市场
30-day new postings, one column per day stacked by market. Each column provides the exact date and count.|过去 30 天的新增职位。每根柱按市场堆叠，可查看当天日期和新增数。
Market Breadth region|招聘广度市场筛选
New roles by institution|按机构统计新增职位
Market Breadth daily filters and information|招聘广度日期筛选与说明
Selected date|所选日期
Previous day|前一天
Next day|后一天
Bubble colors|气泡颜色图例
The horizontal axis shows average listing age; the vertical axis shows median age. The dashed line marks where the two are equal. Larger bubbles represent more active roles. Colour shows the leading market or a mix of markets. Select a bubble to see that organization’s jobs.|横轴为平均在招天数，纵轴为中位在招天数。虚线表示两者相等。气泡越大，有效职位越多；颜色表示主要招聘市场或跨市场分布。选择气泡可查看该机构的职位。
Relationship Management & Coverage|客户关系管理与覆盖
Acquisition & Direct Sales|客户拓展与直销
Product Specialist & Advisory|产品专家与顾问服务
Customer Service & Frontline|客户服务与一线业务
Investment Banking & Financing Origination|投资银行与融资项目承揽
Markets Sales|金融市场产品销售
Investment Research & Strategy|投资研究与策略
Portfolio Management|投资组合管理
Quantitative Research & Modelling|量化研究与建模
Trading & Market Making|交易与做市
Credit Risk & Underwriting|信用风险与授信审查
Financial Crime, KYC & AML|金融犯罪防控、客户尽调与反洗钱
Compliance & Regulatory Advisory|合规与监管咨询
Enterprise, Operational & Business Risk|全面风险、操作风险与业务风险管理
Internal Audit|内部审计
Independent Model Validation|独立模型验证
Corporate & Employee Investigations|企业及员工行为调查
Banking Operations|银行运营
Securities & Fund Operations|证券与基金运营
Client Onboarding & Implementation|客户准入与服务实施
Product Management|产品管理
Business Analysis & Requirements|业务分析与需求管理
Strategy & Business Management|战略与业务管理
Experience Design & Research|用户体验设计与研究
Project, Programme & Change Management|项目、项目群与变革管理
Software Engineering|软件工程
Platform, Infrastructure & SRE|平台、基础设施与站点可靠性工程
Technology Architecture|技术架构
Cybersecurity|网络安全
Data Engineering|数据工程
Data Science & Machine Learning|数据科学与机器学习
Technology Management & Delivery|技术管理与交付
Data Analytics & Business Intelligence|数据分析与商业智能
Finance, Accounting & FP&A|财务、会计与财务规划分析
Treasury & ALM|资金与资产负债管理
HR & People Services|人力资源与员工服务
Marketing & Communications|市场营销与传播
Administration & Corporate Services|行政与企业服务
Actuarial & Insurance Pricing|精算与保险定价
Legal Counsel|法律顾问
Insurance Underwriting|保险核保
Insurance Claims|保险理赔
Other Clear Profession|其他明确职能
Occupational Mandate Unclear|职能尚不明确
Not Applicable|不适用
Client Coverage Support / Assistant RM|客户覆盖支持与客户经理助理
Trade & Supply Chain Finance Structuring|贸易及供应链融资方案
Private Equity & Direct Investment|私募股权及直接投资
Agency Trade Execution|代理交易执行
Credit Analysis & Recommendations|信贷分析与建议
Market Risk|市场风险
Operational & Non-Financial Risk|操作与非财务风险
First-Line Business Controls|业务一线控制
Independent Liquidity Risk Oversight|独立流动性风险监督
Fund Valuation & Accounting|基金估值与会计
Trade Support & Confirmation|交易支持及确认
Custody & Corporate Actions|托管与公司行动
Product Control & P&L Verification|产品控制与损益核验
Regulatory Reporting|监管报送
Budgeting & Business Performance Analysis|预算与经营分析
Bancassurance Distribution|银保渠道经营
Reinsurance Placement|再保险安排
Personal / Retail Banking|个人与零售银行
Wealth & Affluent Banking|财富管理与富裕客群服务
Private Banking|私人银行
Commercial / SME Banking|商业银行与中小企业金融
Corporate Banking|公司银行
Corporate & Institutional Banking|企业与机构银行
Institutional Banking|机构银行
Transaction Banking|交易银行
Securities Services|证券服务
Global Markets|全球金融市场
Investment Banking|投资银行
Asset Management|资产管理
Insurance|保险
Corporate & Shared Functions|集团职能与共享服务
Multiple Business Lines|多条业务线
Other Explicit Business|其他明确业务
Business Assignment Unclear|业务归属尚不明确
Private Markets|私募市场
Brokerage|经纪业务
Exchange / CCP / CSD|交易所、中央对手方及中央证券存管机构
Payments & Acquiring|支付与收单
Consumer Finance|消费金融
Reinsurance|再保险
Financial Technology|金融科技
Years of experience|经验年限
Relevant experience|相关经历
Asset Management (inferred)|资产管理（推断）
Mandatory requirement|硬性门槛
Stated requirement|列明要求
Preferred|优先
Alternative qualification|替代路径
Inferred skill|推断能力
People management|人员管理
Credit approval|授信审批
Investment discretion|投资决定
Own client portfolio|独立客户组合
Individual performance target|个人业绩指标
Budget authority|预算权
Licence requirement|牌照资质
Fixed-term contract|定期合同
Permanent contract|长期合同
Shift work|轮班
Outsourced role|派遣外包
Business travel|出差
Work authorization|工作许可
Client acquisition|开拓客户
Development programme|培养项目
Talent pool|人才储备
Multiple roles|多岗招聘
Not a specific vacancy|非具体职位
Owns the outcome|负责结果
Makes decisions|决策
Makes recommendations|建议
Independent challenge|独立质询
Execution|执行
Coordination|协调
Support|支持
Monitoring|监测
Manages managers who have their own teams|管理多层团队，有下属经理负责带人
Formal people-management responsibilities|承担正式人员管理职责
Leads team delivery; direct reports and appraisal authority are not confirmed|牵头团队交付，直属下属及考核权未确认
Provides mentoring; direct people management is not confirmed|承担带教，未确认直接管理下属
Individual delivery; direct people management is not confirmed|以个人交付为主，未确认直接管理下属
Explicitly no direct reports|明确无直属下属
Conflicting management language; confirm reporting lines|人员管理表述有冲突，需确认汇报关系
Manages direct reports, sets their objectives and gives performance feedback|直接管理下属，负责设定工作目标和绩效反馈
Formal management responsibility, including performance reviews|负责团队成员绩效考核，有正式管理职责
Has confirmed direct reports and people-management responsibility|明确有直属下属，承担人员管理职责
Leads team delivery, explicitly without direct reports|负责团队交付，明确无直属下属
Messages are public. Don’t include personal information.|留言公开，请勿填写个人信息。
Like|点赞
Unlike|取消点赞
Role analysis|职位解读
Career value and risks|价值与风险
Assessment based on the job description|基于 JD 的研判
Application requirements|申请条件
Open a finding to see its source.|点按结论查看原文
Only the available job description text was analyzed.|仅分析已保留的正文。
The posting gives conflicting contract durations. Check the source.|合同期限有冲突，请核对原文。
Job description excerpts|JD 原文摘录
Job description excerpts · AI analysis unavailable|JD 原文摘录 · 未生成 AI 解读
Analysis text is in Simplified Chinese; source excerpts are unchanged.|分析正文为简体中文，原文摘录保留来源语言。
Job title keyword|职位标题关键词
Exclude keywords in job titles|屏蔽标题关键词
Clear all|全部清除
Compact view|紧凑排列
Toggle list density|切换密度
How Active Roles Are Distributed: Mapping Geographic Density Over Time|有效职位如何分布：各地招聘密度与时间变化
New Postings:|新增发布：
A Rolling 30-Day Snapshot|滚动 30 日概览
Market Breadth:|招聘广度：
18 institutions we watch closely|重点跟踪的 18 家机构
Top 30 Institutions by Active Roles: Who Is Hiring and Where?|有效职位数前 30 家机构：谁在招聘，在哪里招聘？
Citywalk: A City-Level View of CN Roles|城市漫步：中国大陆城市招聘分布
Positive additions by institution|各机构新增职位
Window ending on selected date|以所选日期为截止日的统计周期
Choose an end date and a 1D, 7D or 30D window to see roles first recorded across 18 tracked institutions. Tile area represents additions; the institution list includes exact counts and zeros. Reposts are excluded.|选择截止日期及 1 天、7 天或 30 天周期，查看 18 家机构在该期间首次收录的职位。方块面积代表新增数量，机构清单列出准确数量及零值。不含重发职位。
Bubble size indicates active roles|气泡大小反映有效职位数
Darker, larger tiles show more new roles. Reposts excluded.|方块越大、颜色越深，新增职位越多。不含重发职位。
Actions|操作
Analyze|解读
Synced to account|已同步至账号
Syncing…|正在同步…
Offline · Sync will retry automatically|暂未同步 · 恢复网络后自动重试
Storage unavailable. Keep this page open until sync completes.|浏览器存储不可用，当前更改请保持页面打开直至同步
Storage full. Keep this page open until sync completes.|浏览器存储已满，请保持页面打开直至同步
Reconnect to sync changes before signing out.|尚有更改未同步，请恢复网络后再退出
Sign-out failed. Check your connection and try again.|退出失败，请检查网络后重试
Could not load your account or page. Check your connection and try again.|账号或页面加载失败，请检查网络后重试。
Reload|重新加载
Track hiring in mainland China, Hong Kong and Singapore. Check availability on the original listing.|跟踪中国内地、香港和新加坡的招聘动态。请以原帖为准核实职位是否仍然开放。
Saved roles and searches, hidden firms, blocked keywords, read status, application history, in-site alerts, followed firms, outside applications and notes.|收藏的职位与搜索、屏蔽的机构和关键词、已读状态、申请历程、站内提醒、关注的机构、站外申请和备注。
Device|本机
Theme and display density.|主题和显示密度。
Pending changes sync on reconnect. Avoid sensitive details in notes.|恢复连接后自动同步待提交的更改。请勿在备注中填写敏感信息。
Local records import once into the first account used. Accounts stay separate.|本地记录只会导入首次使用的账号。各账号的数据独立保存。
/ PUBLIC FEEDBACK|/ 公开反馈
Reload messages|重新加载留言
Account|账号
Saved roles, hidden organizations, excluded keywords, read status and application history are stored in your site account and synced across devices signed into that account. Saved searches, in-site alerts, followed firms, external applications and notes also sync. Alerts are in-site only. Avoid sensitive details in notes.|收藏、屏蔽机构与关键词、已读状态、申请历史、已存搜索、站内提醒、关注机构、站外申请及备注随同一账号跨设备同步。提醒仅在站内显示，备注请勿填写敏感信息。
This device|本机
Theme and display density stay on this device.|主题与显示密度只保存在本机。
Offline|离线
Your browser automatically syncs pending changes when it reconnects.|恢复连接后，浏览器自动同步待提交的更改。
First sync|首次同步
Existing local records are imported once into the first account that uses sync. Accounts stay separate.|原有本地记录只导入首个使用同步的账号一次，各账号数据相互独立。
No exclusions yet. Add a title word or phrase.|暂无屏蔽词。可添加职位名称中的词或短语。
Remove keyword|移除屏蔽词
Unblock|取消屏蔽
Show jobs from this organization|取消屏蔽机构
Hide jobs from this organization|屏蔽该机构
Job actions|职位操作
Show or hide job description|查看或收起职位描述
Analyze with Gemini|使用 Gemini 分析职位
Loading job description…|正在加载职位描述…
Could not load the job description. Try again later.|职位描述暂时无法加载，请稍后重试。
Other regions|其他地区
Unknown employer|未知机构
Hiring type|招聘类型
Role overview|岗位本质
Business line|业务条线
Service line undisclosed|具体服务条线未披露
Core function|核心职能
Insufficient evidence to identify the function|职责不足以判定职能
Key responsibilities|核心职责
Scope of delivery unclear|具体交付边界未明确
Decision rights|明确权责
Team management|团队管理
Direct reports and appraisal authority unspecified|未明确是否有直属下属或考核权
Career value|职位价值
Insufficient evidence to assess career value|职责证据不足，暂不判断职业积累
Role risks|岗位风险
No specific employment or work restrictions confirmed|原文未证实具体用工或履职约束
Questions to ask|关键追问
Sign in again to analyze this role.|请重新登录后分析。
Gemini quota unavailable. Try again later.|Gemini 额度暂不可用，请稍后再试。
Too many requests. Try again later.|请求过于频繁，请稍后再试。
Gemini configuration or API access unavailable.|Gemini 尚未配置或 API 权限不可用。
Refresh to check for a job description.|当前职位缺少可分析的正文，请刷新后查看。
The fallback model timed out. Try again later.|备用模型也未及时返回，请稍后再试。
Gemini is unavailable in this region.|Gemini 当前不支持此请求的服务地区。
Gemini rejected the API key. Check its validity.|Gemini 拒绝了 API 密钥，请检查密钥有效性。
Free access unavailable for this project.|当前项目没有可用的免费访问权限。
Configured models unavailable for this project.|项目暂时无法使用已配置的模型。
The analysis could not be verified against the job description.|返回的结论没有通过原文证据校验。
Analysis cache unavailable.|分析缓存暂不可用。
Gemini could not complete the analysis. Try again later.|Gemini 未完成分析，请稍后重试。
Gemini returned no text.|Gemini 未返回正文。
Checking business line, responsibilities and authority…|正在核对业务条线、职责和管理权限…
Checking evidence. Review the original requirements below.|正在核对证据，先看原文中的要求。
Analysis service updated. Refresh the page.|分析服务已更新，请刷新页面。
Request timed out after 35 seconds. Try again later.|网络等待超过 35 秒，请稍后再试。
Up to 12 roles are shown. Active counts cover the entire market.|公开预览最多 12 条。有效职位数以完整市场为准。
Showing saved jobs. Updates are temporarily unavailable.|当前使用上次保存的职位数据，最新同步暂不可用。
Try again|重新获取
Hiring type unavailable|招聘类型数据暂不可用
Cached roles lack hiring type. Use Full mode or reconnect for updates.|当前缓存还没有招聘类型信息。请选择 Full mode 或重新连接网络获取最新数据。
Page rendering failed|页面数据处理失败
Jobs downloaded but could not be displayed. Reload this page.|职位数据已获取，但页面渲染发生错误。请重新加载。
Page resources unavailable|页面资源加载失败
Required scripts failed to load. Refresh and try again.|必要的页面脚本未完整加载，请刷新重试。
Access to jobs restricted|职位数据访问受限
Job data temporarily unavailable|职位数据文件暂不可用
Job data missing (HTTP 404). Try again later.|服务器未找到本次数据文件（HTTP 404），请稍后再试。
Could not load jobs|职位数据加载失败
Download timed out. Check your connection and try again.|数据下载超时，请检查网络连接后重试。
Could not fetch or read data. Check your connection and try again.|数据请求或解析失败，请检查网络后重试。
Show closed roles too|取消仅显示有效职位
New messages|新留言
Display name|留言昵称
Name (optional, defaults to anonymous)|昵称（可留空，默认匿名）
Message|留言内容
Write a message… (500 characters max)|写点什么…（最多 500 字）
Just now|刚刚
Reply name|回复昵称
Name (optional)|昵称（可空）
Reply text|回复内容
Reply… (500 characters max)|回复…（最多 500 字）
Anonymous|匿名
Reply|回复
Delete|删除
Unpin|取消置顶
Pin|置顶
📌 Pinned|📌 置顶
Refresh unavailable. Showing existing messages.|暂时无法更新，已保留当前留言
Posting…|发布中…
Could not post. Try again later.|发布失败，后台可能还没连通～
Could not reply. Try again later.|回复失败，后台可能没连通～
Could not save your like. Try again later.|点赞暂时没有同步，请稍后再试～
Action failed|操作失败～
Delete this message and its replies?|确定删除吗？子回复也会一并删除。
Could not delete|删除失败～
Exit admin mode?|退出管理员模式？
Admin mode off|已退出管理员模式
Enter admin password|请输入管理员密码：
Admin mode on|已进入管理员模式
Incorrect password|密码错误
Verification failed. Try again later.|验证失败，后台可能没连通～
Admin session expired. Sign in again.|管理员身份已失效，请重新解锁
All organizations|全部机构
Account settings|账号设置
Preparing sync…|正在准备账号同步…
Saved roles, applications, exclusions and reading history sync across devices.|收藏、申请进度、屏蔽与已读状态随账号同步
Sync now|立即同步
Sign out|退出登录
My account|我的账号
Synced|已同步
Retry|重试
Sign out|退出登录
Loading…|加载中…
Saved roles|我的收藏
Keyword exclusions|关键词屏蔽
Search jobs|搜索职位
South China Sea islands|南海诸岛
Taiwan|台湾
Yangtze Delta|长三角
Pearl River Delta|珠三角
Beijing region|京津冀
Share of mapped roles|占已定位职位
Job count|职位
employers|家机构
None|无
Top employers|主要招聘机构
Guangzhou–Foshan|“广州–佛山”
NEW ←  AVERAGE LISTING AGE (DAYS)  → OLDER|新 ← 平均在招天数 → 久
MEDIAN LISTING AGE (DAYS) → OLDER|中位在招天数 → 久
Apr|4月
Jul|7月
Oct|10月
Jan|1月
In progress|统计中
No matching jobs|没有符合条件的职位
No matching saved jobs|没有符合条件的收藏
No matches in the preview|预览中没有匹配的职位
Use a shorter keyword or reset filters.|试试更短的关键词，或重置筛选。
Sign in to filter all listings.|登录后可在完整列表中筛选。
Select the star beside a role to save it.|点击职位旁的星标即可收藏。
Average age|平均在招天数
Median age|中位在招天数
All-market roles|全部市场职位
Click, or tap again, to show these roles|点击或再次轻触查看相关职位
Your session has expired. Sign in to continue.|会话已过期，请重新登录。
This sign-in could not be verified. Please try again.|无法验证此次登录，请重试。
This sign-in has timed out. Please try again.|登录超时，请重试。
Sign-in was cancelled. You can try again when you are ready.|已取消登录，可随时重试。
We could not complete sign-in. Please try again.|登录未完成，请重试。
Your session has expired. Please sign in again.|会话已过期，请再次登录。
Sign-in is temporarily unavailable. Please try again later.|暂时无法登录，请稍后重试。
Unable to reach sign-in. Check your connection and try again.|无法连接登录服务，请检查网络后重试。
You have signed out.|已退出登录。
You are already signed in.|你已登录。
Opening Google…|正在打开 Google…
Use another Google account|使用其他 Google 账号
Close sign-in|关闭登录窗口
About|关于
Full mode|全部模式
Direct mode|直招模式
Agency mode|中介模式
Sign in|登录
The Hiring Landscape|金融招聘动态
Where finance|金融机构
is hiring|在哪里招聘
.|？
Market Coverage|市场覆盖
Active Roles|有效职位
Mainland China|中国大陆
Hong Kong|香港
Singapore|新加坡
Watch the market.|跟踪市场变化，
Glean signal from the noise.|识别招聘趋势，
Find your next move.|发现下一个机会。
The Landscape in Numbers|市场概览
Browse all roles|浏览全部职位
across three markets|覆盖三个市场
Institutions|招聘机构
with active listings|目前有在招职位
New in 7 Days|近七日新增
including closed listings|含已关闭职位
vs the prior 7 days|较此前七日
Avg. age (days)|平均天数
Average Listing Age|平均在招天数
days since first seen|自首次收录起计
Source|数据来源
Last Updated|最后更新
Visits|访问量
Hide charts|隐藏图表
Show charts|显示图表
Active roles by market|各市场有效职位
Active today, grouped by date first seen.|当前有效职位，按首次收录日期分组。
New postings · 30 days|近三十日发布职位
Overview|总览
Top 30|前30家
Citywalk|城市漫步
Data notes|数据说明
Market views|市场视图
Method|口径
Daily additions · Last 30 days|每日新增 · 最近30天
Last 30 days · Excludes reposts|最近30天 · 不含重发
Excludes reposts|不含重发
Institution view|机构视图
Most active|活跃职位最多
Full table  →|完整榜单  →
A role can appear in more than one city. City shares use mapped roles.|跨城职位可计入多座城市。城市占比以已定位职位为分母。
More about the data ↗|更多数据说明 ↗
Tile area shows actual additions; colour intensity compares institutions within the selected window. Reposts excluded.|方块面积表示实际新增量；颜色深浅用于比较所选周期内的各机构。不含重发。
Market breadth|招聘广度
New roles at 18 tracked institutions · Reposts excluded|跟踪 18 家机构的新增职位 · 不含重复发布
new roles across|个新增职位，覆盖
institutions|家机构
Darker, larger tiles show more new roles. Reposts excluded.|面积越大、颜色越深，新增职位越多。已排除重复发布。
ALL|全部地区
Top 30 institutions|招聘规模前 30 家机构
Citywalk · Mainland China|城市招聘地图 · 中国大陆
Expand|展开
Collapse|收起
Table|表格
Chart|图表
Institution|机构
Type|类型
Active roles|在招职位
Mean days|平均天数
Median days|中位天数
Direct|直招
Agency|猎头
Intermediary|中介
Other|其他
Platform|平台
Mostly Mainland China|主要在中国大陆
Mostly Hong Kong|主要在香港
Mostly Singapore|主要在新加坡
No market above 60%|单一市场不超过 60%
Area = active roles|面积代表有效职位数
Read mean listing age across and median age up. The dashed diagonal marks parity. Bubble area shows active roles and colour shows the dominant hiring market or a diversified mix. Select a bubble to see roles.|横轴为平均在招天数，纵轴为中位天数。虚线表示两者相等。面积表示有效职位数，颜色表示主要招聘市场。点击气泡查看职位。
Job listings|职位列表
active roles|个有效职位
active role|个有效职位
roles|个职位
Active only|仅看有效
All|全部
City|城市
Unspecified|城市未标明
All dates|全部时间
All organizations|全部机构
Today|今天
Past 7 days|近 7 天
Saved|收藏
Compact|紧凑
Keywords|屏蔽词
Hide jobs whose titles contain any of these keywords.|标题含匹配关键词的职位将被隐藏。
Hide jobs by title keyword|管理屏蔽词
Hide jobs whose titles contain any of these keywords.|隐藏标题含这些关键词的职位
Add keyword|添加屏蔽词
Search roles, employers or cities|搜索职位、机构或城市
Reset|重置筛选
Filters|筛选
Close|关闭
Closed|已关闭
Feedback|留言
Message board|留言板
Leave a message|欢迎留言
Post message|发布留言
Loading messages…|留言加载中…
Data notes|数据说明
Source: LinkedIn. Check the original posting before applying.|来源为 LinkedIn，定时采集。申请前请核对原帖。
Explore the full job directory|浏览完整职位库
Sign in to access all roles|登录查看全部职位
Loading history…|正在加载历史数据…
History unavailable · Showing one day|历史数据不足，已切换至单日
Loading city map…|正在加载城市地图…
Active CN roles|CN 有效职位
Mapped to a city|已定位到城市
Cities|涉及城市
Multi-city roles|跨城职位
City ranking|城市排名
Roles|涉及职位
Area = roles|圆面积 = 涉及职位
This city only|仅此城市
Shared|跨城共享
Map source and licence|地图数据来源与许可
No matching roles|未找到匹配的职位
Try another search or clear filters.|试试调整筛选条件或清空搜索关键词。
Back to top|回到顶部
List controls|列表操作
Back to job listings|返回职位列表
A City-Level View of CN Roles|中国大陆城市招聘分布
Citywalk:|城市漫步：
Who Is Hiring and Where?|谁在招聘，在哪里招聘？
Top 30 Institutions by Active Roles:|有效职位数前 30 家机构：
Mapping Geographic Density Over Time|各地招聘密度与时间变化
How Active Roles Are Distributed:|有效职位如何分布：
View options|视图设置
Continue with Google|使用 Google 登录
Continue with GitHub|使用 GitHub 登录
Sign out|退出登录
Role history|职位历史
Company Insight|机构概览
Analyze|分析
Job description|职位描述
Hide organization|屏蔽机构
Remove from saved|取消收藏
Save|收藏此职位
Saved only|只看收藏
Switch to dark mode|切换至暗色
Switch to light mode|切换至亮色
Site navigation|网站导航
Key metrics|核心数据
Loading visit count|访问数加载中
Visit count unavailable|统计服务暂不可用，尚未取得访问总数
Next Journey · home|Next Journey · 首页
Recruitment mode|招聘范围
Change the scope of all job data and charts|切换全部职位数据及图表的统计范围
Market coverage|市场覆盖
Top 30 institutions by number of roles|职位数量最多的 30 家公司
Page actions|页面操作
Filter by market|按地区筛选
Filter by Mainland China city|按中国大陆城市筛选
Filter by date first recorded|按首次记录日期筛选
Filter by institution|按机构筛选
Clear institution filter|清除机构筛选
Roles posted or reposted in the past 7 days, including roles that have since closed|近7天发布或重发的职位，包含其后关闭的职位
Median days since first recorded for active roles. Reposting does not reset this measure.|有效职位距首次记录的天数中位数，重发不重置
Median listing age|在招天数中位数
Average days since first recorded for active roles. Reposting does not reset this measure.|有效职位距首次记录的平均天数，重发不重置
Days since first recorded|距首次记录的天数
Listing age distribution|在招天数分布
Time to close is measured from the date first recorded to the recorded closure date. Reposting does not reset the start date.|标记关闭日期减首次记录日期；重新发布不重置起点。这是观测到的职位存续时长
Time to close|关闭用时
Median|中位数
Mean|平均数
Hiring activity|招聘分析
Past four weeks|近4周明细
Roles posted and closed in the last four seven-day periods|最近四个7天窗口的发布与关闭职位
No active roles.|当前没有有效职位。
No postings or closures were recorded in the past 14 days.|近14天未记录到新增或关闭，近期没有可见的职位流转。
As many roles were posted as closed|新增与关闭数量相当
Period|时间窗口
New postings|发布
Net change|差额
Postings minus closures among retained records. This is not the change in active roles; reopened roles and deleted records are excluded.|当前保留记录中的新增数减关闭数；不是有效职位库存的实际变化，重开及已清理历史不在事件统计内
Past 7 days|近7天
Prior 7 days|前7天
14–21 days ago|14–21天前
21–28 days ago|21–28天前
No messages yet|还没有留言
Could not load messages. Try again.|留言加载失败，请重试。
Save role|收藏职位
Remove from saved roles|从收藏中移除
Feedback|反馈
Open feedback|打开反馈
New Postings: A Rolling 30-Day Snapshot|新增发布：滚动 30 日概览
Market Breadth: 18 institutions we watch closely|招聘广度：重点跟踪的 18 家机构`.split('\n').map(line=>line.split('|'));
pairs.push(...[
 [
  "Skip to content",
  "跳到正文"
 ],
 [
  "Back to jobs",
  "返回职位"
 ],
 [
  "/ ABOUT",
  "/ 关于"
 ],
 [
  "From opportunity",
  "从发现机会"
 ],
 [
  "to outcome.",
  "到收获结果。"
 ],
 [
  "We offer a data-driven view of finance hiring and a clear way to manage your applications.",
  "通过金融招聘数据了解市场，管理你的求职进度。"
 ],
 [
  "Compare recorded roles across regions, institutions and time to make informed choices. Save opportunities worth pursuing, record each stage yourself, and follow your progress in My Journey's Sankey visualization.",
  "按地区、机构和时间比较职位，收藏感兴趣的机会，记录每个阶段，并通过「我的求职」桑基图跟踪进展。"
 ],
 [
  "View jobs",
  "查看职位"
 ],
 [
  "We don't monitor new openings in real time.",
  "本站不实时监测新职位。"
 ],
 [
  "We don't match roles to your résumé.",
  "不提供简历匹配。"
 ],
 [
  "We don't tailor your CV or cover letter to individual job descriptions.",
  "不代写针对单个职位的简历或求职信。"
 ],
 [
  "DATA AT A GLANCE",
  "数据概览"
 ],
 [
  "RSS schedule",
  "RSS 更新频率"
 ],
 [
  "Every 6 hours",
  "每六小时"
 ],
 [
  "Markets",
  "市场范围"
 ],
 [
  "Listings come from LinkedIn, not employers’ career sites. We check feeds on a schedule. Details and status checks run separately, so some roles may be missed, appear late or close between checks. Confirm availability on the original posting.",
  "职位来自 LinkedIn。职位采集、详情及状态核验分别定时进行，可能存在遗漏、延迟或两次检查之间已关闭的情况。请以原帖为准。"
 ],
 [
  "COVERAGE",
  "覆盖范围"
 ],
 [
  "tracked firms",
  "家重点机构"
 ],
 [
  "We follow 18 selected institutions and supplement their LinkedIn listings with roles found through keyword searches. Coverage is selective, not a complete picture of finance hiring.",
  "我们跟踪 18 家机构，并通过关键词搜索补充其他职位。覆盖范围有限，不能代表整个金融招聘市场。"
 ],
 [
  "View tracked firms",
  "查看重点机构"
 ],
 [
  "IN THIS GUIDE",
  "本页目录"
 ],
 [
  "Find & review roles",
  "查找和查看职位"
 ],
 [
  "My Journey",
  "我的求职"
 ],
 [
  "Access & sync",
  "账号与同步"
 ],
 [
  "Guestbook",
  "留言板"
 ],
 [
  "/ THE HIRING LANDSCAPE",
  "/ 招聘市场"
 ],
 [
  "Active roles and institutions",
  "有效职位与招聘机构"
 ],
 [
  "Totals cover roles still marked active and the organizations listing them. Listing age is measured from the first recorded date. Last Updated shows the most recent successful data update (UTC+8).",
  "总数包括仍标为有效的职位及发布这些职位的机构。职位天数从首次收录日算起。最后更新显示最近一次成功更新数据的时间（UTC+8）。"
 ],
 [
  "We compare today and the previous six calendar days with the seven days before them. Today is incomplete. Select the total to browse those listings, including roles that have since closed.",
  "比较含今天在内的七个自然日与此前七日。今天尚未结束。点击数字可查看该批职位，包括后来关闭的职位。"
 ],
 [
  "The stack groups today’s active roles by date first seen. Its slope shows how recently those roles appeared. It cannot tell you how many vacancies were open on a past date.",
  "按首次发现日期展示当前仍有效的职位。曲线斜率反映新增分布，不能用来推断历史在招数量。"
 ],
 [
  "Daily additions",
  "每日新增"
 ],
 [
  "Each bar counts roles first recorded that day. Reposts do not add to the count. Closed listings still count if their records are retained; removing records can revise past totals.",
  "每根柱表示当天首次收录的职位。重发不重复计入。已关闭但仍保留记录的职位继续计入；移除记录可能改变历史数字。"
 ],
 [
  "Market Breadth",
  "招聘广度"
 ],
 [
  "Select an end date and a 1, 7 or 30 day window. Area represents newly recorded roles at 18 tracked institutions. Employers with no additions are listed separately.",
  "跟踪 18 家机构的首次新增。选择结束日期和 1、7 或 30 日窗口。零新增机构另列，不占图形面积。"
 ],
 [
  "Recruitment modes",
  "招聘模式"
 ],
 [
  "Direct mode shows employers classified as direct. Agency mode includes all remaining employers. Full mode combines both. The selector updates all market charts and the list. This browser remembers your choice.",
  "直招模式仅含直接雇主，中介模式涵盖其余招聘方，全部模式包含两者。选择同步更新图表及列表，保存在当前浏览器。"
 ],
 [
  "Top 30 Institutions by Active Roles",
  "有效职位最多的 30 家机构"
 ],
 [
  "Larger bubbles represent more active roles. The axes show average and median days since first recorded; reposting does not reset listing age. If a bubble moves to avoid overlap, a line points to its plotted position. Select an institution to see its roles, or switch to the table.",
  "气泡越大，有效职位越多。横轴和纵轴分别为自首次收录起的平均和中位天数，重发不重新计时。若为避免重叠而挪动气泡，细线指向其实际位置。可选中机构查看其职位，也可切换到表格。"
 ],
 [
  "Mainland China by city",
  "中国大陆城市"
 ],
 [
  "Explore the distribution of recorded roles across mainland Chinese cities.",
  "按城市了解已收录职位的分布。"
 ],
 [
  "/ FIND & REVIEW ROLES",
  "/ 查找和查看职位"
 ],
 [
  "Find and review roles",
  "查找与查看职位"
 ],
 [
  "Search & filters",
  "搜索与筛选"
 ],
 [
  "Search job titles, organizations or cities. Job descriptions are not searched. The list groups roles by the date we recorded the listing or its repost. Listing age and the date filter use the first recorded date.",
  "可按职位名称、机构或城市搜索，不搜索职位描述全文。列表按职位或重发的收录日期分组；职位天数和日期筛选以首次收录日为准。"
 ],
 [
  "Expand a listing to review available responsibilities and requirements, or open the original posting on LinkedIn.",
  "展开查看已收录的职责和要求，或前往 LinkedIn 阅读原帖。"
 ],
 [
  "Compare an institution’s active and closed listings, recent additions and observed listing durations.",
  "比较机构的有效和已关闭职位、近期新增与在招时长。"
 ],
 [
  "Role history",
  "职位历史"
 ],
 [
  "On desktop, some roles include earlier listings with the same institution, title and region. Similar records may represent different vacancies.",
  "桌面端部分职位可查看同机构、同地区、同标题的早期记录。这些记录可能对应不同岗位。"
 ],
 [
  "Role analysis",
  "职位解读"
 ],
 [
  "Open a job description and select Analyze on desktop or mobile. Gemini reviews the published job text for business context, responsibilities, decision rights and hiring requirements. Expand a conclusion to check its source. Unstated conditions remain unconfirmed. This feature does not assess your suitability for the role.",
  "展开职位描述并点击分析。Gemini 根据原文梳理业务背景、职责、决策权限和招聘要求。展开结论可核对出处。未披露条件保持未确认，不评估个人匹配度。"
 ],
 [
  "/ APPLICATION TRACKING",
  "/ 求职跟踪"
 ],
 [
  "Saved roles",
  "已收藏职位"
 ],
 [
  "Star roles to build a shortlist, filter out unwanted institutions or title keywords, and see which listings you have opened.",
  "收藏机会，屏蔽机构或标题关键词，查看已读记录。"
 ],
 [
  "Application progress",
  "申请进展"
 ],
 [
  "Record each stage yourself—Applied, Recruiter Contact, interviews, Offer, No Response or Rejected. Your history is preserved; the site does not infer outcomes from LinkedIn.",
  "自行记录已申请、招聘方联系、面试、录用、无回复或拒绝。本站保留历史，不从 LinkedIn 推断结果。"
 ],
 [
  "Sankey visualization",
  "桑基图"
 ],
 [
  "Follow saved roles from their regions through your recorded application stages and outcomes. The width of each flow represents the number of roles, not the likelihood of an offer. Saved roles in the selected recruitment mode are included, regardless of the job-list filters. Full mode includes all saved roles; switching modes never deletes your application history.",
  "从地区到申请阶段和结果，流线宽度表示职位数量，不代表录用概率。范围取决于招聘模式，不受职位列表筛选影响。全部模式包含所有收藏，切换模式不会删除申请历史。"
 ],
 [
  "/ YOUR ACCOUNT",
  "/ 你的账号"
 ],
 [
  "Across devices",
  "跨设备同步"
 ],
 [
  "Before sign-in",
  "登录前"
 ],
 [
  "View the hiring overview and up to 12 latest active listings, filtered to the selected mode. The same public sample is used in every mode. Sign in with Google to search the full list and manage your applications.",
  "查看市场概览和最多 12 条最新有效职位。各模式对同一公开样本进行筛选。使用 Google 登录后可搜索全部职位并管理申请。"
 ],
 [
  "After sign-in",
  "登录后"
 ],
 [
  "Saved roles, exclusions, read markers and application history sync across devices. Offline changes are retried when you reconnect; theme and list density are saved locally in each browser.",
  "收藏、屏蔽、已读和申请历史跨设备同步。恢复网络后自动重试，主题和密度仅保存在本机。"
 ],
 [
  "Privacy policy",
  "隐私政策"
 ],
 [
  "Desktop:",
  "桌面端"
 ],
 [
  "Press",
  "按"
 ],
 [
  "to focus search or",
  "聚焦搜索框，或按"
 ],
 [
  "to change theme. Open My Journey from the account menu or saved-only view.",
  "切换主题。从账号菜单或收藏视图打开「我的求职」。"
 ],
 [
  "Mobile:",
  "移动端"
 ],
 [
  "Date, organization and saved-role filters are shown above the job list. Swipe left on a job card, away from its buttons, for quick actions. My Journey uses a landscape canvas on portrait screens.",
  "职位列表上方可按日期、机构或收藏筛选。在职位卡片非按钮区域向左滑动可查看快捷操作。竖屏时求职图表使用横向画布。"
 ],
 [
  "/ DATA NOTES",
  "/ 数据说明"
 ],
 [
  "Is “new” the original posting date?",
  "新增日期是原始发布日期吗？"
 ],
 [
  "Not necessarily. It is the earliest date retained in the site’s records; some historical entries use dates recovered from the source. Reposting never resets the listing’s age or its new listing date.",
  "不一定。它是本站保留的最早记录日期，部分历史日期由数据源恢复。重复发布不会重置日期或在招天数。"
 ],
 [
  "Does “active” mean a role is still open?",
  "有效职位一定还在招聘吗？"
 ],
 [
  "Not necessarily. “Active” means the site has not marked the role as closed; “closed” does not mean the position has been filled. Check the original listing before applying.",
  "不一定。有效表示本站尚未将其标记为关闭。关闭也不表示已招满，请申请前核实原帖。"
 ],
 [
  "Why are some job descriptions incomplete?",
  "为什么部分职位描述不完整？"
 ],
 [
  "Full-description collection currently prioritizes selected roles in mainland China. Some Hong Kong and Singapore listings include only summary details; check LinkedIn for the original description.",
  "完整描述优先覆盖部分中国大陆职位。港新部分职位仅有摘要，请查看 LinkedIn 原文。"
 ],
 [
  "Can I apply directly on Next Journey?",
  "可以在本站直接申请吗？"
 ],
 [
  "No. We don't submit applications. Open the original LinkedIn listing and follow the employer’s application instructions.",
  "本站不代为投递。请打开 LinkedIn 原帖并遵照招聘方说明申请。"
 ],
 [
  "/ GUESTBOOK",
  "/ 留言板"
 ],
 [
  "Feedback & conversation",
  "反馈与交流"
 ],
 [
  "Questions and suggestions are welcome. No sign-in is required, and names are optional. Messages are public and limited to 500 characters; please do not share sensitive information.",
  "无需登录，昵称可选。留言公开，限 500 字，请勿填写敏感信息。"
 ],
 [
  "Open Guestbook",
  "打开留言板"
 ],
 [
  "Jobs home",
  "职位首页"
 ],
 [
  "Privacy",
  "隐私"
 ],
 [
  "Back to top ↑",
  "回到顶部 ↑"
 ],
 [
  "ACCOUNT & PRIVACY",
  "账号与隐私说明"
 ],
 [
  "Account and privacy",
  "账号与隐私"
 ],
 [
  "Google handles sign-in. We keep your stable Google identifier, display name and verified email to identify your account. We do not receive your Google password or retain provider access tokens long term.",
  "登录通过 Google 完成。网站保存 Google 账号的稳定标识、显示名称及已验证的邮箱，用于识别你的网站账号；网站不获取你的 Google 密码，也不长期保存登录提供商的访问令牌。"
 ],
 [
  "Saved roles, excluded employers and keywords, and read status sync across devices. Existing browser records migrate once to the first syncing account. Accounts are kept separate thereafter. Account-specific caches and pending changes stay in this browser and sync when reconnected. Theme and density stay local.",
  "收藏、屏蔽机构、屏蔽词和已读状态保存在网站账号中，在使用同一账号的浏览器和设备间同步。当前浏览器原有记录会一次性迁入首次使用同步的账号，之后不同账号独立保存。浏览器保留账号专属缓存及待同步更改；网络恢复后自动补传。主题和显示密度仍为本地设置。"
 ],
 [
  "When you request a role analysis, job text with contact details filtered out and role context are sent to Google Gemini. Free services may use content for product improvement. Saved roles, applications and account details are excluded. Results can be reused across accounts and are cached for 90 days.",
  "点击职位分析时，网站会将经过联系方式过滤的招聘正文和职位背景提交给 Google Gemini，免费服务可能将内容用于改进产品。不会提交收藏、申请记录或账号信息。相同职位分析结果可跨账号复用，服务端缓存有效期为 90 天。"
 ],
 [
  "Signing out revokes this session. Contact the administrator via the guestbook to delete your account and associated data. Google’s privacy policy applies to Google sign-in.",
  "退出登录将撤销当前会话。如需删除账号及关联数据，请通过网站留言板联系管理员。Google 登录适用 Google 的隐私政策。"
 ],
 [
  "Back to jobs",
  "返回网站"
 ],
 [
  "Skip to sign in",
  "跳到登录"
 ],
 [
  "LinkedIn finance jobs",
  "LinkedIn 金融职位"
 ],
 [
  "Continue browsing",
  "继续浏览"
 ],
 [
  "Try again",
  "重试"
 ],
 [
  "New accounts are created automatically",
  "首次登录将自动创建账号"
 ],
 [
  "Back to roles",
  "返回职位"
 ]
]);
// Reviewed public documentation and feedback labels.
pairs.push(
 ['Account & privacy','账号与隐私'],['ACCOUNT SETTINGS','账号设置'],
 ['Market overview','市场概览'],['All employers','全部机构'],['Direct employers','直招机构'],['Agencies','招聘中介'],
 ['We track 18 selected institutions and supplement their LinkedIn listings with keyword searches. Coverage is selective. Listings come from LinkedIn, not employers’ career sites.','我们追踪 18 家重点机构，并通过关键词搜索补充其 LinkedIn 职位。覆盖范围有限。职位来自 LinkedIn，而非雇主招聘官网。'],
 ['Check the original posting for availability.','请查看原帖确认职位是否仍可申请。'],
 ['Anonymous','匿名'],['Write your feedback','填写反馈']
);
// Public guides and guestbook use the same live translation pass as the board.
pairs.push(
 ['Market','市场'],['Jobs','职位'],['My Jobs','我的求职'],['Main navigation','主导航'],['In this guide','本页目录'],['ABOUT NEXT JOURNEY','关于 NEXT JOURNEY'],
 ['What the data covers','数据覆盖范围'],['Before you apply','申请之前'],
 ['Explore finance hiring across three markets, save roles and track your applications.','了解三地金融招聘动态，收藏职位并跟踪申请进度。'],
 ['Listings cover mainland China, Hong Kong and Singapore. They come from LinkedIn, not employers’ career sites.','职位覆盖中国大陆、香港及新加坡。信息来自 LinkedIn，而非雇主招聘官网。'],
 ['Check the original posting for availability. Details and status checks run separately; a role may appear late or close between checks.','申请前请查看原帖确认职位仍开放。职位详情与状态分别核验，收录可能滞后，职位也可能在两次检查之间关闭。'],
 ['Site visits · last recorded','最近记录的访问总数'],['Sign-in','登录'],['Saved data & sync','已保存的数据与同步'],
 ['Account deletion','账号删除'],['Open public feedback','打开公开留言板'],['Public feedback','公开反馈'],
 ['Public discussion','公开讨论'],['Everyone can read these messages. Leave out contact details and other personal information.','所有人都可以阅读留言。请勿填写联系方式或其他个人信息。'],
 ['Name · optional','名字（选填）'],['Message','留言内容'],['Post publicly','公开发布'],['Reply publicly','公开回复']
);
const en=new Map(pairs.map(([a,b])=>[b,a])),zh=new Map(pairs);
// Mixed-language labels in previously cached analyses are taxonomy, not quotations.
for(const [raw,label] of [['客户覆盖支持 / Assistant RM','Client Coverage Support / Assistant RM'],['Asset Management（推断）','Asset Management (inferred)']]){
 en.set(raw,label);zh.set(raw,zh.get(label));
}

const keys=new WeakMap();
let chinese=false;
try{chinese=localStorage.getItem('nj-language')==='zh'}catch{}
function translate(raw){
 const s=raw.trim();
 if(!s)return raw;
 let out=(chinese?zh:en).get(s);
 const bubble=s.match(/^(.*) · ([\d,]+) 个职位 · 平均 ([\d.]+) 天 · 中位 ([\d.]+) 天\. Show these roles$/);
 if(!out&&bubble){
  const [,name,n,avg,med]=bubble;
  out=chinese?`${name} · ${n} 个有效职位 · 平均 ${avg} 天 · 中位 ${med} 天。查看职位`:
    `${name} · ${n} active ${n==='1'?'role':'roles'} · Average ${avg} days · Median ${med} days. View roles`;
 }
 const cityRank=s.match(/^(并列)?第\s*(\d+)\s*\/\s*(\d+)$/);
 if(!out&&!chinese&&cityRank)out=`${cityRank[1]?'Tied rank':'Rank'} ${cityRank[2]} of ${cityRank[3]}`;
 const cityView=s.match(/^(长三角|珠三角|京津冀)城市放大图$/);
 if(!out&&!chinese&&cityView)out=({'长三角':'Yangtze River Delta','珠三角':'Pearl River Delta','京津冀':'Beijing–Tianjin–Hebei'})[cityView[1]]+' close-up';
 const postingBar=s.match(/^(\d{1,2}) ([A-Z]{3,4}): (\d+) new postings( so far)?((?:, (?:CN|HK|SG|OTHER) \d+)*)$/);
 if(!out&&chinese&&postingBar){
  const [,day,month,n,partial,markets]=postingBar;
  const m=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(month.slice(0,3))+1;
  if(m)out=`${m}月${day}日：${partial?'截至目前，':''}新增 ${n} 个职位${markets.replace(/, /g,'；').replace(/OTHER/g,'其他地区')}`;
 }
 const breadth=s.match(/^(.*) · (No new roles|[\d,]+ new roles?) · (\d{4}-\d{2}-\d{2}) · (all regions|CN|HK|SG)$/);
 if(!out&&chinese&&breadth){
  const [,name,activity,date,region]=breadth;
  out=`${name} · ${activity==='No new roles'?'无新增职位':'新增 '+activity.split(' ')[0]+' 个职位'} · ${date} · ${region==='all regions'?'全部地区':region}`;
 }
 const history=s.match(/^(Show|Hide|View all) ([\d,]+) listings(?: with this exact title)?$/);
 if(!out&&chinese&&history)out=(history[1]==='Hide'?'收起':'查看')+history[2]+' 条同名职位记录';
 if(!out&&chinese&&s.match(/^[\d,]+ listings?$/))out=s.replace(/ listings?$/,' 条职位记录');
 const regions={'中国大陆':'Mainland China','大陆':'Mainland China','香港':'Hong Kong','新加坡':'Singapore'};
 const localizedRegions={'Mainland China':'中国大陆','Hong Kong':'香港','Singapore':'新加坡'};
 const share=s.match(/^([\d,]+) active roles · ([\d.]+)% of the three markets$/);
 const showRoles=s.match(/^Show ([\d,]+) (Mainland China|Hong Kong|Singapore) roles$/);
 if(!out&&chinese&&share)out='有效职位 '+share[1]+' 个，占三地 '+share[2]+'%';
 if(!out&&chinese&&showRoles)out='查看'+localizedRegions[showRoles[2]]+'的 '+showRoles[1]+' 个职位';
 const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const shortZhDate=value=>value.replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b/g,
  (_,d,m)=>(monthNames.indexOf(m==='Sept'?'Sep':m)+1)+'月'+d+'日');
 const chartDate=s.match(/^Currently active roles first recorded by (.+)$/);
 if(!out&&chinese&&chartDate){
  const parsed=new Date(chartDate[1].replace(/\bSept\b/,'Sep')+' UTC');
  const date=Number.isNaN(parsed.getTime())?shortZhDate(chartDate[1]):new Intl.DateTimeFormat('zh-CN',{dateStyle:'full',timeZone:'UTC'}).format(parsed);
  out='首次收录不晚于 '+date+'、目前仍在招的职位';
 }
 const timeline=s.match(/^([^·]+?) · (\d+) currently active roles first recorded by (.+?) · \+(\d+) first recorded that day$/);
 if(!out&&timeline){
  const [,region,total,date,daily]=timeline;
  out=chinese?region+'：首次收录不晚于 '+shortZhDate(date)+'、目前仍在招的职位 '+total+' 个；其中 '+daily+' 个在当天首次收录':
    (regions[region]||region)+': '+total+' currently active role'+(total==='1'?'':'s')+' first recorded by '+date+'; '+daily+' first recorded that day';
 }
 if(!out&&!chinese)out=s
 .replace(/^访问数 ([\d,]+)(?:；)?/,'Visits: $1. ').replace(/^上次成功更新：|上次成功更新：/,'Last updated: ').replace('；统计服务暂不可用','; visit count service unavailable').trimEnd()
 .replace(/^屏蔽词 \(([\d,]+)\)$/,"Keywords ($1)").replace(/^([\d,]+) 条原文$/,(_,n)=>n+(n==="1"?" excerpt":" excerpts"))
 .replace(/^已屏蔽机构 /,'Hidden organizations ').replace(/^回复 · /,'Reply · ').replace(/^留言，有 (.+) 条新留言$/,'Feedback · $1 new')
 .replace(/^(\d+) 分钟前$/,'$1m ago').replace(/^(\d+) 小时前$/,'$1h ago')
 .replace(/^首次收录于/,'First seen ').replace(/^关闭日期 /,'Closed ').replace(/^薪资历史 /,'Salary history ').replace('，当前薪资 ', ', current salary ').replace(/^薪资 /,'Salary ').replace('；查看历史薪资',', view salary history')
 .replace(/^共 ([\d,]+) 条 · /,'$1 listings · ').replace('按收录或重发日期排列','By date recorded or reposted').replace(/^筛选 · /,'Filters · ').replace(/^有效 ([\d,]+)$/,'$1 active').replace(/^预览 (\d+) 条 · 登录查看全部$/,'Preview of $1 · Sign in for all roles')
 .replace(/^(\d+)天前$/,'$1d ago').replace(/^([\d–]+) 天前$/,'$1 days ago').replace(/^(\d+) 天及以上$/,'$1+ days')
 .replace(/^(.+) 在 (CN|HK|SG|OTHER) 的有效职位：([\d,]+)$/,(m,org,region,count)=>count+(count==='1'?' active role':' active roles')+' at '+org+' · '+region)
 .replace(/^全部 (\d+) 个城市$/,'All $1 cities').replace(/第\s*(\d+)\s*\/\s*(\d+)/,'Rank $1/$2')
 .replace(/^共 (.+) 个 CN 有效职位，其中 (.+) 个（(.*)）只标注到省份或“中国”，未计入地图与排名。$/,'Of $1 active CN roles, $2 ($3) lack city data and are excluded.')
 .replace('跨城职位（如','Multi-city roles such as ').replace('）分别计入每个涉及的城市，因此各城市职位之和大于已定位职位。',' count in each city. City totals can exceed mapped roles.')
 .replace(/^(\d+) 个城市 · 放大 /,'$1 cities · ').replace(/^查看(.+)的全部职位$/,'Show all roles at $1').replace('仅显示有效职位','Active roles only').replace('只看有效职位','Active roles only');
 if(!out&&chinese){
  out=s.replace(/^Keywords \(([\d,]+)\)$/,'屏蔽词 ($1)').replace(/^([\d,]+) excerpts?$/,'$1 条原文').replace(/^([\d.]+) days$/,'$1 天').replace(/^(\d+) institutions with no new roles$/,'$1 家机构无新增职位').replace(/^if you would like to leave a message$/,'欢迎留言');
  if(/^[A-Z][a-z]{2}, \d+ [A-Z][a-z]{2,3} \d{4}$/.test(s)){
   const when=new Date(s.replace(/\bSept\b/,'Sep')+' UTC');
   if(!Number.isNaN(when.getTime()))out=new Intl.DateTimeFormat('zh-CN',{dateStyle:'full',timeZone:'UTC'}).format(when);
  }
  out=out.replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b/g,(_,d,m)=>('Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.indexOf(m==='Sept'?'Sep':m)/4+1)+'月'+d+'日');
 }
 return raw.replace(s,()=>out||s);
}
window.translateUI=translate;
function apply(node){
 const text=node.nodeType===3,el=text?node.parentElement:node;
 if(!el||el.nodeType!==1||el.closest('script,style,#language,#coPanel,.ri blockquote,[data-source-language],.gb-mtext,.gb-mname[data-author],.job-title,.job-history-heading p,.mono,.job-city,.gb-content,#company option:not([value="all"])'))return;
 if(el.closest('.company-name')&&!el.closest('.co-count'))return;
 if(el.closest('.job-jd-text')&&!el.closest('.job-jd-note'))return;
 if(text&&el.closest('.bl-chip'))return;
 if(text&&node.data.trim()==='.'&&!el.matches('.nj-title-period'))return;
 for(const name of text?['text']:['placeholder','aria-label','title']){
  const value=text?node.data:el.getAttribute(name);
  if(!value||!value.trim())continue;
  let cache=keys.get(node);if(!cache)keys.set(node,cache={});
  if(text&&el.closest("textarea"))continue;
  const src=cache[name]?.value===value?cache[name].src:value;
  const result=text&&el.matches('#company option[value="all"]')?(chinese?'全部机构':'All organizations'):translate(src);
  cache[name]={src,value:result};
  if(result!==value){if(text)node.data=result;else el.setAttribute(name,result)}
 }
}
function scan(root){
 apply(root);
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
 while(walk.nextNode())apply(walk.currentNode);
}
const language=document.querySelector('#language'),pageTitle=document.title;
function sync(){
 document.documentElement.lang=chinese?'zh-CN':'en';
 if(pageTitle&&!document.querySelector('#marketCharts'))document.title=translate(pageTitle);
 if(language){
  language.textContent=chinese?'简中':'EN';
  const target=chinese?'切换为英文':'Switch to Simplified Chinese';
  language.setAttribute('title',target);language.setAttribute('aria-label',target);
 }
 scan(document.body);
}
language?.addEventListener('click',()=>{
 chinese=!chinese;try{localStorage.setItem('nj-language',chinese?'zh':'en')}catch{}
 sync();window.dispatchEvent(new Event("languagechangeui"));
});
sync();
new MutationObserver(records=>{
 for(const r of records){
  if(r.type==='childList'){for(const node of r.addedNodes)if(node.isConnected)scan(node)}
  else apply(r.target);
 }
}).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','placeholder']});
})();
