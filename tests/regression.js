/* Test regression cho index.html. Chạy: cd tests && npm install && npm test
   Có thể trỏ sang file khác: node regression.js /duong/dan/index.html
   Backend được giả lập bằng stub fetch, KHÔNG gọi mạng, KHÔNG đụng Sheet thật. */
const fs = require('fs'), path = require('path');
const {JSDOM, VirtualConsole} = require('jsdom');
const FILE = process.argv[2] || path.join(__dirname, '..', 'index.html');
const HTML = fs.readFileSync(FILE, 'utf8').replace(/<script src=[^>]*><\/script>/g, '');
const STAFF = [{Ma: 'NV08', HoTen: 'Admin Test', VaiTro: 'Quản lý', SDT: "'0909999999", PIN: "'4321"}];
const wait = ms => new Promise(r => setTimeout(r, ms));
let pass = 0; const fails = [];

async function boot(opt = {}){
  const posts = [], gets = [], srv = {orders: [], details: [], calls: [], down: false, staff: opt.staff || STAFF, config: [], all: opt.all || []};
  /* Backend có đăng nhập phía máy chủ: opt.api = 14. srv.pins {SĐT: PIN}, srv.token = phiên còn hiệu lực, srv.reply = ép trả lời. */
  srv.pins = {'0909999999': '4321'}; srv.token = 'T1';
  const pub = () => srv.staff.map(x => ({Ma: x.Ma, HoTen: x.HoTen, VaiTro: x.VaiTro, SDT: x.SDT}));
  const server14 = (b, url) => {
    if(!b) return /action=config/.test(url) ? {ok: true, api: 14, config: srv.config} : {ok: false, auth: true, api: 14};
    posts.push(b);
    if(srv.reply[b.action]) return srv.reply[b.action];
    if(b.action === 'login') return srv.pins[b.phone] === b.pin ? {ok: true, token: srv.token, user: {id: 'NV08', name: 'Admin Test', role: 'Quản lý', phone: b.phone}} : {ok: false, badlogin: true, api: 14};
    if(b.action === 'guestpoll') return {ok: true, orders: srv.orders.filter(x => b.ids.includes(x.MaDon)), details: srv.details.filter(x => b.ids.includes(x.MaDon)), calls: []};
    if(b.token ? b.token !== srv.token : !['saveorder', 'callstaff'].includes(b.action)) return {ok: false, auth: true, api: 14};
    if(b.action === 'poll') return {ok: true, orders: srv.orders, details: srv.details, calls: srv.calls, serverTime: Date.now()};
    if(b.action === 'getdata') return {ok: true, data: {staff: pub(), orders: srv.all}};
    return {ok: true};
  };
  srv.reply = {};
  const errors = [], vc = new VirtualConsole(); vc.on('jsdomError', e => { if(!/not implemented/i.test(e.message)) errors.push(e.message); });
  const dom = new JSDOM(HTML, {url: 'https://app.test/' + (opt.hash || ''), runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w){
      w.localStorage.setItem('haibeo_menu_override', 'day'); // không phụ thuộc giờ chạy test
      Object.entries(opt.storage || {}).forEach(([k, v]) => w.localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)));
      w.scrollTo = () => {}; w.prints = 0; w.print = () => { w.prints++; };
      w.fetch = (url, o) => {
        if(srv.down) return Promise.reject(new Error('offline'));
        if(opt.api) return Promise.resolve({json: async () => JSON.parse(JSON.stringify(server14(o && o.method === 'POST' ? JSON.parse(o.body) : null, url)))});
        if(o && o.method === 'POST'){ posts.push(JSON.parse(o.body)); return Promise.resolve({json: () => Promise.resolve({ok: true})}); }
        const a = /action=(\w+)/.exec(url)[1]; gets.push(a);
        const j = a === 'poll' ? {ok: true, orders: srv.orders, details: srv.details, calls: srv.calls, serverTime: Date.now()}
          : a === 'config' ? {ok: true, config: srv.config} : {ok: true, data: {staff: srv.staff, orders: srv.all, details: srv.allDetails}};
        return Promise.resolve({json: () => wait(a === 'getdata' ? opt.slowStaff || 0 : 0).then(() => JSON.parse(JSON.stringify(j)))});
      };
    }});
  const w = dom.window, ev = s => w.eval(s);
  await wait(30);
  if(!opt.hash && !opt.noLogin){
    w.document.querySelector('#gatePhone').value = '0909999999'; w.document.querySelector('#gatePin').value = '4321';
    w.document.querySelector('#gateGo').click(); await wait(20);
  }
  const $ = s => w.document.querySelector(s);
  const click = s => { const e = $(s); if(!e) throw new Error('không thấy ' + s); e.click(); };
  const merge = () => ev('hbMergeRemote')(JSON.parse(JSON.stringify({orders: srv.orders, details: srv.details, calls: srv.calls})));
  return {dom, w, ev, $, click, posts, gets, srv, merge, errors, sent: a => posts.filter(p => p.action === a), close: () => w.close()};
}
const row = (id, ban, st) => ({MaDon: id, Ban: ban, Kenh: 'Tại quán', TrangThai: st || 'moi', ThoiGian: new Date().toISOString(), GhiChu: ''});
const det = (id, mid, n, st, more) => Object.assign({MaDon: id, MaMon: mid, SoLuong: n, DonGia: 50000, TrangThai: st || 'cho', DaIn: 0, GhiChu: ''}, more);
const eq = (a, b, m) => { if(JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' nhận ' + JSON.stringify(a) + ', cần ' + JSON.stringify(b)); };
const ok = (v, m) => { if(!v) throw new Error(m || 'sai'); };
async function test(name, fn, opt){
  let a;
  try { a = await boot(opt); await fn(a); eq(a.errors, [], 'lỗi JS'); pass++; console.log('ĐẠT  ' + name); }
  catch(e){ fails.push(name); console.log('LỖI  ' + name + '\n       ' + e.message); }
  finally { if(a) a.close(); }
}
const add = (a, tid, mid, n) => { a.ev('staffAddItems')(tid); for(let i = 0; i < n; i++) a.click('[data-sinc="' + mid + '"]'); a.click('#staffConfirm'); };

(async () => {
  const outOrder = (id, ban, items) => ({id, table: ban, src: 'Tại quán', at: Date.now(), note: '', paid: false, items});

  /* --- MẤT ĐƠN / MẤT TIỀN --- */
  await test('Gọi thêm đúng món đã ra: bếp vẫn thấy suất mới ở trạng thái chờ', a => {
    const M = a.ev('menuItemsNow().find(m=>!m.out).id');
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', M, 1, 'xong')]; a.merge();
    add(a, 'B01', M, 1);
    const o = a.sent('saveorder').pop().order;
    ok(o.items.some(i => i.menuId === M && i.st === 'cho' && i.qty === 1), 'đơn gửi lên không còn suất chờ: ' + JSON.stringify(o.items));
  });
  await test('Mỗi lượt gọi thêm là một đơn riêng, hai máy cùng thêm không đè nhau', a => {
    const M = a.ev('menuItemsNow().find(m=>!m.out).id');
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', M, 1, 'cho')]; a.merge();
    add(a, 'B01', M, 2);
    const o = a.sent('saveorder').pop().order;
    ok(o.id !== 'DH1', 'vẫn ghi vào đơn cũ'); eq(o.items[0].qty, 2);
    eq(a.ev('ordersOfTable("B01").length'), 2);
  });
  await test('Outbox quá 120s vẫn không bỏ món Sheet chưa có', a => {
    a.ev('HB_OUTBOX')['save:DH1'] = {kind: 'save', since: Date.now() - 200000, lastTry: Date.now(), order: outOrder('DH1', 'B01', [{mid: 'M45', qty: 3, st: 'cho'}])};
    a.ev('hbOutboxCheck')({orders: [row('DH1', 'B01')], details: [det('DH1', 'M45', 1)]});
    ok(a.ev('HB_OUTBOX')['save:DH1'], 'đơn bị bỏ âm thầm');
  });
  await test('Đơn Sheet đã thanh toán mà máy còn món chưa lên: tách phần thiếu thành đơn mới', a => {
    a.ev('ORDERS').push(outOrder('DH1', 'B01', [{mid: 'M45', qty: 3, price: 50000, st: 'cho'}]));
    a.ev('HB_OUTBOX')['save:DH1'] = {kind: 'save', since: Date.now(), lastTry: Date.now(), order: outOrder('DH1', 'B01', [{mid: 'M45', qty: 3, price: 50000, st: 'cho'}])};
    const d = {orders: [row('DH1', 'B01', 'thanhtoan')], details: [det('DH1', 'M45', 1)]};
    a.ev('hbOutboxCheck')(d); a.ev('hbMergeRemote')(d);
    ok(!a.ev('HB_OUTBOX')['save:DH1'], 'đơn cũ còn kẹt'); eq(a.ev('tableDue("B01")'), 100000);
  });
  await test('Tải lại trang khi thanh toán chưa xác nhận: bàn không hiện nợ lại', a => {
    eq(a.ev('tableDue("B01")'), 0);
    a.srv.orders = [row('DH1', 'B01'), row('DH2', 'B01')]; a.srv.details = [det('DH1', 'M45', 1), det('DH2', 'M45', 1)]; a.merge();
    eq(a.ev('tableDue("B01")'), 0, 'sau khi gộp Sheet:');
  }, {storage: {haibeo_outbox: {
    'save:DH1': {kind: 'save', since: Date.now(), lastTry: Date.now(), order: outOrder('DH1', 'B01', [{mid: 'M45', qty: 1, price: 50000, st: 'cho'}])},
    'pay:DH1,DH2': {kind: 'pay', since: Date.now(), lastTry: Date.now(), payload: {orders: ['DH1', 'DH2']}}}}});

  await test('Đơn kẹt vì trùng mã đơn cũ: cấp mã mới, giữ đủ món và lượt thu tiền', async a => {
    a.ev('hbOutboxCheck')({orders: [], details: []}); await wait(20);
    const o = a.sent('saveorder').pop().order; ok(o.id !== 'DH10AAA', 'vẫn mã cũ'); eq([o.ban, o.items[0].qty], ['B18', 2]);
    eq(Object.keys(a.ev('HB_OUTBOX')).sort(), ['pay:' + o.id, 'save:' + o.id]); eq(a.ev('ORDERS[0].id'), o.id);
  }, {all: [Object.assign(row('DH10AAA', 'B02', 'thanhtoan'), {ThoiGian: '2026-12-01T00:00:00Z'})], storage: {haibeo_outbox: {
    'save:DH10AAA': {kind: 'save', since: 1, lastTry: 1, tries: 5, warned: true, order: outOrder('DH10AAA', 'B18', [{mid: 'M45', qty: 2, price: 50000, st: 'cho'}])},
    'pay:DH10AAA': {kind: 'pay', since: 1, lastTry: Date.now() + 1e6, warned: true, payload: {orders: ['DH10AAA']}}}}});
  await test('Đơn chậm mạng nhưng không trùng mã: giữ nguyên mã', async a => {
    a.ev('hbOutboxCheck')({orders: [], details: []}); await wait(20);
    eq(a.sent('saveorder').map(x => x.order.id), ['DH10BBB']);
  }, {storage: {haibeo_outbox: {'save:DH10BBB': {kind: 'save', since: 1, lastTry: 1, tries: 5, warned: true, order: outOrder('DH10BBB', 'B18', [{mid: 'M45', qty: 1, price: 50000, st: 'cho'}])}}}});

  /* --- THANH TOÁN --- */
  await test('Khách gọi thêm lúc mở màn thanh toán: không thu theo tổng cũ', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('openPay')('B01');
    a.ev('ORDERS').push(outOrder('DH2', 'B01', [{mid: 'M46', qty: 2, price: 70000, st: 'cho'}]));
    a.click('#payConfirm');
    eq(a.sent('payorder').length, 0, 'đã thu theo tổng cũ:');
    a.click('#payConfirm');
    const p = a.sent('payorder'); eq(p.length, 1); eq(p[0].orders, ['DH1', 'DH2']); eq(p[0].total, Math.round(190000 * 1.08));
  });
  await test('Món mới từ máy khác tự làm mới màn thanh toán, giữ VAT/giảm giá đã chọn', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('openPay')('B01'); a.click('[data-vat="0"]'); a.click('[data-disc="10"]'); a.click('[data-pm="Tiền mặt"]');
    a.srv.orders.push(row('DH2', 'B01')); a.srv.details.push(det('DH2', 'M46', 1)); a.merge();
    ok(/90\.000/.test(a.$('#payConfirm').textContent), a.$('#payConfirm').textContent);
    eq(a.ev('payMethod'), 'Tiền mặt');
  });
  await test('Bấm đúp xác nhận thu: chỉ 1 hóa đơn, 1 dòng sổ quỹ', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('openPay')('B01'); const b = a.$('#payConfirm'); b.click(); b.click();
    eq(a.ev('BILLS.length'), 1); eq(a.ev('HB.cash.length'), 1); eq(a.sent('payorder').length, 1);
    ok(a.$('#finishBtn'), 'mất màn hóa đơn');
  });
  await test('Bàn đã thu ở máy khác: màn thanh toán không thu lần hai', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('openPay')('B01'); const b = a.$('#payConfirm');
    a.srv.orders[0].TrangThai = 'thanhtoan'; a.merge(); b.click();
    eq(a.sent('payorder').length, 0); eq(a.ev('BILLS.length'), 0);
  });
  await test('Tiền thừa trên hóa đơn tính sau giảm giá; đơn giá in là giá chốt lúc gọi', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 2)]; a.merge();
    a.ev('openPay')('B01'); a.click('[data-vat="0"]'); a.click('[data-disc="10"]'); a.click('[data-pm="Tiền mặt"]');
    a.$('#cashIn').value = '100000'; a.$('#cashIn').dispatchEvent(new a.w.Event('input')); a.click('#payConfirm');
    ok(/thừa 10\.000/.test(a.$('.receipt').textContent), 'tiền thừa sai');
    ok(/2 x 50\.000/.test(a.$('#posArea').textContent), 'đơn giá in sai');
  });
  await test('Số hóa đơn không trùng và doanh thu còn sau khi tải lại', async a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('openPay')('B01'); a.click('#payConfirm');
    const id = a.ev('BILLS[0].id'), saved = a.w.localStorage.getItem('haibeo_bills');
    ok(id !== 'HD208', 'số hóa đơn quay về HD208 mỗi lần tải lại'); ok(saved, 'hóa đơn không được lưu');
    const b = await boot({storage: {haibeo_bills: saved}}); const n = b.ev('todayRevenue()'); b.close(); eq(n, 54000);
  });
  await test('Báo cáo không cộng số mẫu', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('openPay')('B01'); a.click('#payConfirm'); a.ev('go')('baocao'); a.ev('rReportDay')();
    const t = a.$('#view-baocao').textContent;
    ok(!/2\.145\.000|2\.610\.000|2\.664\.000|454\.000|5,1%/.test(t), 'còn số mẫu'); ok(/Hóa đơn đã thu1bàn/.test(t), 'số hóa đơn sai');
  });

  const sale = (id, daysAgo, total, more) => Object.assign(row(id, 'B01', 'thanhtoan'), {ThoiGian: new Date(Date.now() - daysAgo * 86400000).toISOString(), TongTien: total, GiamDiem: 0, HinhThucTT: 'Chuyển khoản'}, more);
  await test('Doanh thu lấy từ Sheet: máy chưa thu đơn nào vẫn thấy đủ, ngày cũ không mất', async a => {
    a.srv.all = [sale('DH1', 0, 108000), sale('DH2', 0, 100000, {GiamDiem: 5000}), sale('DH3', 1, 300000), sale('DH4', 400, 700000), Object.assign(row('DH5', 'B02'), {TongTien: 999000})];
    a.srv.allDetails = [det('DH1', 'M45', 2), det('DH2', 'M01', 2)];
    await a.ev('hbPullStaff')(); eq(a.ev('todayRevenue()'), 203000); eq(a.ev('lastDays(2)[0].rev'), 300000);
    a.ev('go')('tongquan'); ok(/203/.test(a.$('#view-tongquan').textContent)); a.ev('go')('baocao');
    for(const f of ['rReportDay', 'rReportMonth', 'rReportYear']){ a.ev(f)(); const t = a.$('#view-baocao').textContent; ok(!/NaN|Infinity|undefined/.test(t), f + ' hiện số lỗi'); ok(!/1,98|2,35|999\.000/.test(t), f + ' có số không thật'); }
  });
  await test('Doanh thu không cộng hai lần khi hóa đơn máy này đã lên Sheet; máy khác thu thì cộng ngay', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 2)]; a.merge();
    a.ev('openPay')('B01'); a.click('#payConfirm'); const paid = a.ev('todayRevenue()'); ok(paid > 0, 'vừa thu chưa thấy doanh thu');
    a.srv.orders = [sale('DH1', 0, paid)]; a.merge(); eq(a.ev('todayRevenue()'), paid);
    a.srv.orders.push(sale('DH2', 0, 50000)); a.merge(); eq(a.ev('todayRevenue()'), paid + 50000); eq(a.ev('todayBillCount()'), 2);
  });
  await test('Quán chưa có đơn nào: báo cáo ngày, tháng, năm và trợ lý không hiện số lỗi', a => {
    a.ev('go')('baocao'); for(const f of ['rReportDay', 'rReportMonth', 'rReportYear']){ a.ev(f)(); ok(!/NaN|Infinity|undefined/.test(a.$('#view-baocao').textContent), f); }
    ok(!/NaN|undefined/.test(a.ev('aiDailyReport()')));
  });

  /* --- IN PHIẾU BẾP --- */
  await test('In phiếu bếp: chỉ đánh dấu khi xác nhận đã ra giấy', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 2)]; a.merge();
    a.ev('printKitchen')('DH1');
    eq(a.w.prints, 1); eq(a.sent('printmark').length, 0, 'đánh dấu trước khi in xong:');
    eq(a.ev('kitchenNewItems(ORDERS[0]).length'), 1);
    a.click('#kpOk'); eq(a.sent('printmark')[0].items, [{mid: 'M45', printedQty: 2}]); eq(a.ev('kitchenNewItems(ORDERS[0]).length'), 0);
  });
  await test('In phiếu bếp cả bàn nhiều đơn: in một lần, đủ món', a => {
    a.srv.orders = [row('DH1', 'B01'), row('DH2', 'B01')]; a.srv.details = [det('DH1', 'M45', 1), det('DH2', 'M46', 1)]; a.merge();
    a.ev('openTable')('B01'); a.click('[data-act="kprint"]');
    eq(a.w.prints, 1); ok(/DH1/.test(a.$('#posArea').textContent) && /DH2/.test(a.$('#posArea').textContent));
    a.click('#kpOk'); eq(a.sent('printmark').length, 2);
  });

  /* --- BẾP / ĐỒNG BỘ --- */
  await test('Đổi thứ tự món giữa lúc vẽ và lúc bấm: không bấm nhầm món', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1), det('DH1', 'M46', 1)]; a.merge();
    a.ev('go')('bep'); const b = [...a.w.document.querySelectorAll('[data-k]')][0]; const m = b.closest('.k-order').textContent;
    a.ev('ORDERS[0].items.reverse()'); b.click();
    const s = a.sent('kitchen')[0]; ok(m.includes(a.ev('menuById')(s.mid).name), 'bấm nhầm sang ' + s.mid);
  });
  await test('Trạng thái bếp/đã in rớt mạng: tự gửi lại', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.ev('ORDERS[0].items[0].st="xong"'); a.ev('ORDERS[0].items[0].printedQty=1'); a.merge();
    eq(a.sent('kitchen').map(x => x.st), ['xong']); eq(a.sent('printmark').length, 1);
    a.merge(); eq(a.sent('kitchen').length, 1, 'gửi dồn dập:');
  });
  await test('Sửa ghi chú/giá trên máy khác thì máy này thấy', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    a.srv.details[0].GhiChu = 'không hành'; a.srv.details[0].DonGia = 60000; a.merge();
    eq(a.ev('ORDERS[0].items[0].note'), 'không hành'); eq(a.ev('tableDue("B01")'), 60000);
  });
  await test('Menu không tích lũy sự kiện: 50 lượt đồng bộ, 1 cú bấm chạy 1 lần', a => {
    for(let i = 0; i < 50; i++) a.ev('renderAll()');
    a.ev('window.__n=0; { const f = rTables; rTables = function(){ window.__n++; return f(); }; }');
    a.click('#sideNav [data-go="ban"]'); eq(a.w.__n, 1);
  });
  await test('Menu dưới điện thoại không vẽ lại khi không đổi', a => {
    const b = a.$('#bottomNav button'); a.ev('renderAll()'); ok(b === a.$('#bottomNav button'), 'bị vẽ lại, nuốt cú bấm');
  });
  await test('Đồng bộ đơn không xóa ô đang nhập ở màn thiết lập', a => {
    a.ev('go')('quan'); const i = a.$('#view-quan input:not([type=file])'); i.value = 'đang gõ';
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; a.merge();
    ok(a.w.document.contains(i), 'ô nhập bị vẽ lại');
  });
  await test('Nút "Đã đến bàn" trong chi tiết bàn báo lên hệ thống', a => {
    a.srv.calls = [{id: 'C1', table: 'B01', at: Date.now(), kind: 'Gọi nhân viên'}]; a.merge();
    a.ev('openTable')('B01'); a.click('[data-act="ack"]'); eq(a.sent('calldone').map(x => x.id), ['C1']);
  });

  /* --- KHÁCH QR --- */
  await test('Khách QR: không tải danh sách nhân viên', a => { ok(!a.gets.includes('getdata'), 'máy khách gọi getdata'); }, {hash: '#ban=B01'});
  await test('Khách QR: gọi nhân viên rồi vẫn xin thanh toán được', a => {
    a.ev('ORDERS').push(outOrder('DH1', 'B01', [{mid: 'M45', qty: 1, price: 50000, st: 'cho'}]));
    a.ev('guestCall')('Gọi nhân viên'); a.ev('guestBill()');
    eq(a.sent('callstaff').map(x => x.kind), ['Gọi nhân viên', 'Xin thanh toán']);
  }, {hash: '#ban=B01'});
  await test('Khách QR: mạng rớt lâu vẫn giữ đơn, có mạng lại thì gửi tiếp', async a => {
    a.ev('hbGuestTick')(); await wait(20);
    eq(a.sent('saveorder').map(x => x.order.id), ['DH9']);
  }, {hash: '#ban=B01', storage: {haibeo_outbox: {'save:DH9': {kind: 'save', since: Date.now() - 600000, lastTry: Date.now() - 60000, tries: 30, warned: true, order: outOrder('DH9', 'B01', [{mid: 'M45', qty: 1, price: 50000, st: 'cho'}])}}}});
  await test('Khách QR: thấy trạng thái đơn của mình, không nhận đơn bàn khác', async a => {
    a.srv.orders = [row('DH9', 'B01'), row('DH8', 'B02')]; a.srv.details = [det('DH9', 'M45', 1, 'nau'), det('DH8', 'M45', 1)];
    a.ev('gScreen="orders"'); a.ev('hbGuestTick')(); await wait(20);
    eq(a.ev('ORDERS.map(o=>o.id)'), ['DH9']); ok(/Đang nấu/.test(a.$('#phoneRoot').textContent));
  }, {hash: '#ban=B01', storage: {haibeo_guest_orders: [{id: 'DH9', at: Date.now()}]}});

  /* --- TÀI KHOẢN / BẢO MẬT PHÍA APP --- */
  await test('Tài khoản đã xóa không bị máy khác đẩy sống lại (kể cả NV01-06 mẫu)', a => { eq(a.sent('savestaff').length, 0, 'đẩy lại tài khoản:'); });
  await test('Quản lý đặt lại PIN 1234: máy cũ không ghi đè PIN cũ', async a => {
    a.srv.staff = [{Ma: 'NV08', HoTen: 'Admin Test', VaiTro: 'Quản lý', SDT: '0909999999', PIN: '1234'}];
    await a.ev('hbPullStaff')(); eq(a.sent('savestaff').length, 0); eq(a.ev('HB.staff[0].pin'), '1234');
  });
  await test('Tài khoản tạo lúc mất mạng vẫn được đẩy lên', async a => {
    a.ev('HB.staff.push({id:"NV50",name:"Mới",role:"Order",phone:"0911",pin:"5678",_dirty:1})');
    await a.ev('hbPullStaff')(); eq(a.sent('savestaff').map(x => x.row.Ma), ['NV50']); ok(a.ev('HB.staff.some(s=>s.id==="NV50")'));
  });
  await test('Tài khoản đang đăng nhập bị xóa thì tự đăng xuất', async a => {
    a.srv.staff = [{Ma: 'NV09', HoTen: 'Khác', VaiTro: 'Order', SDT: '0908', PIN: '1111'}];
    await a.ev('hbPullStaff')(); eq(a.ev('CUR_USER'), null);
  });
  await test('Máy mới đăng nhập khi danh sách nhân viên còn đang tải: chờ rồi vào, không báo sai PIN', async a => {
    a.$('#gatePhone').value = '0909999999'; a.$('#gatePin').value = '4321'; a.click('#gateGo'); await wait(20);
    ok(!/Sai/.test(a.$('#gateErr').textContent), 'báo sai PIN oan'); await wait(400);
    eq(a.ev('CUR_USER && CUR_USER.id'), 'NV08'); eq(a.gets.filter(x => x === 'getdata').length, 1);
  }, {noLogin: true, slowStaff: 250});
  await test('Dữ liệu lạ từ Sheet không chèn được mã vào màn hình', a => {
    a.srv.orders = [Object.assign(row('DH1', 'B01<img src=x>'), {Kenh: '<img src=x>'})]; a.srv.details = [det('DH1', 'M45', 1)];
    a.srv.calls = [{id: 'C1', table: 'B01', at: Date.now(), kind: '<img id=bad src=x>'}]; a.merge();
    a.ev('go')('don'); a.click('#bellBtn'); ok(!a.$('#bad') && !a.$('#view-don img[src="x"]'), 'chèn được thẻ HTML');
  });

  /* --- ĐĂNG NHẬP PHÍA MÁY CHỦ (backend bản 14) --- */
  const V14 = {api: 14}, idle = () => wait(30);
  await test('Đăng nhập qua máy chủ: mọi lệnh ghi kèm mã phiên, máy không lưu PIN', async a => {
    eq(a.ev('CUR_USER.id'), 'NV08'); add(a, 'B01', 'M45', 1); await idle();
    eq(a.sent('saveorder').pop().token, 'T1'); ok(!/4321/.test(JSON.stringify(Object.entries(a.w.localStorage))), 'PIN còn trong máy');
  }, V14);
  await test('Sai PIN báo sai PIN, bị khóa tạm báo khóa, mất mạng báo mất mạng', async a => {
    const go = async () => { a.$('#gatePhone').value = '0909999999'; a.$('#gatePin').value = '1'; a.click('#gateGo'); await idle(); return a.$('#gateErr').textContent; };
    ok(/^Sai/.test(await go())); a.srv.reply.login = {ok: false, locked: true, api: 14}; ok(/15 phút/.test(await go())); a.srv.down = true; ok(/kết nối/.test(await go())); eq(a.ev('CUR_USER'), null);
  }, {api: 14, noLogin: true});
  await test('Phiên hết hạn: về cổng đăng nhập, đơn chờ còn nguyên', async a => {
    a.srv.down = true; add(a, 'B01', 'M45', 1); await idle(); a.srv.down = false; a.srv.token = 'T2';
    a.ev('hbPoll')(); await idle(); eq(a.ev('CUR_USER'), null); eq(Object.keys(a.ev('HB_OUTBOX')).length, 1);
    a.$('#gatePhone').value = '0909999999'; a.$('#gatePin').value = '4321'; a.click('#gateGo'); await idle();
    a.ev('Object.values(HB_OUTBOX).forEach(e=>e.lastTry=0)'); a.ev('hbPoll')(); await idle(); eq(a.sent('saveorder').pop().token, 'T2');
  }, V14);
  const cu = await boot(), luu = Object.fromEntries(Object.entries(cu.w.localStorage)); cu.close();
  await test('Máy đang đăng nhập kiểu cũ tự chuyển sang phiên mới, không văng ra', async a => {
    a.ev('hbPoll')(); await wait(80); eq([a.ev('CUR_USER && CUR_USER.id'), a.ev('HB_TOKEN')], ['NV08', 'T1']); ok(!/4321/.test(JSON.stringify(Object.entries(a.w.localStorage))));
  }, {api: 14, noLogin: true, storage: luu});
  await test('Sửa nhân viên không gõ PIN thì không gửi PIN mặc định; thêm mới bắt buộc có PIN', async a => {
    await a.ev('hbPullStaff')(); a.ev('staffForm(HB.staff.find(s=>s.id==="NV08"))'); a.click('#sfSave'); await idle(); eq(a.sent('savestaff').pop().row.PIN, '');
    const n = a.sent('savestaff').length; a.ev('staffForm(null)'); a.$('#sfName').value = 'X'; a.$('#sfPhone').value = '0911'; a.click('#sfSave'); await idle(); eq(a.sent('savestaff').length, n);
  }, V14);
  await test('Khách QR chỉ hỏi đơn của mình; đơn bị từ chối thì báo khách gọi nhân viên, không gửi lại mãi', async a => {
    a.srv.reply.saveorder = {ok: false, reject: true, error: 'x'};
    a.ev('gCart={M45:1}'); a.ev('openCart()'); a.click('#gPlace'); await idle();
    eq(a.sent('poll').length + a.sent('getdata').length, 0); eq(Object.keys(a.ev('HB_OUTBOX')).length, 0); ok(/gọi nhân viên/.test(a.$('#toastRoot').textContent));
  }, {api: 14, hash: '#ban=B01'});
  await test('Không đủ quyền thì báo rõ, không im lặng', async a => { a.srv.reply.payorder = {ok: false, denied: true}; add(a, 'B01', 'M45', 1); a.ev('openPay')('B01'); a.click('#payConfirm'); await idle(); ok(/chưa lưu lên hệ thống/.test(a.$('#toastRoot').textContent)); }, V14);
  await test('Đơn đã bị xóa trên hệ thống thì bàn không treo nợ ảo; đơn chờ gửi vẫn giữ', async a => {
    const poll = async () => { a.ev('hbPoll')(); await idle(); };
    await idle(); // chờ lượt poll ngay sau đăng nhập xong
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1)]; await poll(); eq(a.ev('tableDue("B01")'), 50000);
    a.srv.orders = []; a.srv.details = []; add(a, 'B02', 'M45', 1); await poll(); await poll(); eq(a.ev('tableDue("B01")'), 0); ok(a.ev('tableDue("B02")') > 0);
  });

  await test('Điện thoại để chế độ tối app vẫn nền sáng; ô bàn ghi rõ Trống, Có khách, Chờ thu', a => {
    ok(!/prefers-color-scheme/.test(HTML) && /content="only light"/.test(HTML), 'còn đổi theo chế độ tối');
    a.srv.orders = [row('DH1', 'B01'), row('DH2', 'B17')]; a.srv.details = [det('DH1', 'M45', 1), det('DH2', 'M45', 1, 'xong')]; a.merge();
    a.ev('go')('tongquan'); eq(['B01', 'B17', 'B02'].map(t => a.$('[data-ovt="' + t + '"] span').textContent), ['Có khách', 'Chờ thu', 'Trống']);
    a.ev('go')('ban'); eq(['B01', 'B17', 'B02'].map(t => a.$('[data-table="' + t + '"] .chip').textContent), ['Chờ bếp', 'Chờ thanh toán', 'Trống']);
  });

  await test('Tên người gọi món hiện ở Đơn hàng, chi tiết bàn và Báo cáo; đơn cũ không có tên vẫn hiện bình thường', async a => {
    a.srv.orders = [row('DH1', 'B01'), row('DH2', 'B02'), Object.assign(row('DH3', 'B03', 'thanhtoan'), {TongTien: 50000})].map((r, i) => Object.assign(r, {NguoiGoi: ['Lan <i>', '', 'Khách'][i]}));
    a.srv.details = ['DH1', 'DH2', 'DH3'].map(id => det(id, 'M45', 1)); a.merge(); a.ev('go')('don');
    const t = id => a.$('[data-ord="' + id + '"]').textContent; ok(/Người gọi: Lan i/.test(t('DH1'))); ok(!/Người gọi/.test(t('DH2')));
    a.ev('openTable')('B01'); ok(/Người gọi: Lan i/.test(a.$('#modalRoot').textContent)); a.ev('closeModal')();
    eq(a.ev('repList()').map(x => x.by), ['Khách']); eq(a.ev('callerOf')({src: 'QR', by: ''}), 'Khách'); a.ev('go')('baocao'); ok(/Khách/.test(a.$('#repRounds').textContent));
  });

  await test('Báo cáo xem lại hôm qua / ngày bất kỳ: đúng đơn, đúng tên, lọc theo người gọi, quay lại hôm nay', async a => {
    const d = new Date(Date.now() - 5 * 3600000), at = (back, h) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, h).toISOString();
    const pay = (id, back, h, by, t) => Object.assign(row(id, 'B01', 'thanhtoan'), {ThoiGian: at(back, h), NguoiGoi: by, TongTien: t});
    // Q3: 2 giờ sáng nay vẫn thuộc ngày bán hôm qua
    a.srv.orders = [pay('N0', 0, 13, 'Lan', 10000), pay('Q1', 1, 13, 'Mai', 20000), pay('Q2', 1, 13, 'Khách', 30000), pay('Q3', 0, 2, 'Mai', 50000), pay('X5', 5, 13, '', 40000)];
    a.srv.details = a.srv.orders.map(o => det(o.MaDon, 'M45', 1)); a.merge(); a.ev('go')('baocao');
    const ids = () => a.ev('repPaidOrders()').map(x => x.id).sort(), txt = () => a.$('#view-baocao').textContent;
    const pick = v => { a.$('#repDate').value = v; a.$('#repDate').dispatchEvent(new a.w.Event('change')); };
    eq(ids(), ['N0']); ok(/Doanh thu hôm nay/.test(txt()));
    a.click('[data-rd="' + a.ev('bizDayStr(1)') + '"]'); eq(ids(), ['Q1', 'Q2', 'Q3']); ok(/Doanh thu hôm qua/.test(txt()) && /100\.000đ/.test(txt()) && !/Nhận xét nhanh/.test(txt()));
    const th = [...a.$('#repRounds').querySelectorAll('th')].map(x => x.textContent); eq(th[2], 'Kênh'); ok(th.includes('Bàn')); // điện thoại ẩn cột thứ 3
    const s = a.$('#repStaff'); s.value = 'Khách'; s.dispatchEvent(new a.w.Event('change')); eq(ids(), ['Q2']);
    pick(a.ev('bizDayStr(5)')); eq(ids(), []); eq(a.$('#repStaff').value, 'Khách'); a.ev("repStaff = 'all'"); a.ev('rReportDay')(); eq(ids(), ['X5']);
    pick('0002-01-01'); eq(ids(), ['X5']); a.click('[data-rp="day"]'); eq(ids(), ['N0']);
  });

  await test('Hóa đơn trong ngày: gọi nhiều lượt vẫn là 1 hóa đơn, bấm vào thấy từng món, tổng khớp doanh thu', async a => {
    const d = new Date(Date.now() - 5 * 3600000), at = (h, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1, h, m).toISOString();
    const pay = (id, ban, h, m, t, x) => Object.assign(row(id, ban, 'thanhtoan'), {ThoiGian: at(h, m), TongTien: t, ThueVAT: 0, NguoiGoi: 'Mai', HinhThucTT: 'Chuyển khoản'}, x);
    // A1+A2: máy chủ đã lưu chung số, dù cách nhau 3 giờ. A3: cùng bàn, cách 5 phút nhưng là hóa đơn khác.
    a.srv.orders = [pay('A1', 'B01', 11, 0, 100000, {MaHD: 'HD1-AAAA', GioThu: at(14, 30)}), pay('A2', 'B01', 14, 0, 0, {MaHD: 'HD1-AAAA', GioThu: at(14, 30)}), pay('A3', 'B01', 14, 35, 50000, {MaHD: 'HD2-AAAA', GioThu: at(15, 0)}),
      pay('C1', 'B02', 18, 0, 45000), pay('C2', 'B02', 19, 20, 45000), pay('C3', 'B02', 21, 30, 50000)]; // chưa có số: gộp tạm khi cách nhau dưới 90 phút
    a.srv.details = [det('A1', 'M45', 1), det('A2', 'M45', 1), det('A3', 'M45', 1), det('C1', 'M45', 1), det('C2', 'M46', 1), det('C3', 'M45', 1)]; a.merge();
    a.ev('go')('baocao'); a.click('[data-rd="' + a.ev('bizDayStr(1)') + '"]');
    const b = a.ev('salesBills(salesDay(repKey()))'); eq(b.map(x => [x.no, x.rounds.length, x.total, x.est]), [[1, 2, 100000, false], [2, 1, 50000, false], [3, 2, 90000, true], [4, 1, 50000, true]]);
    const t = a.$('#view-baocao').textContent; ok(/4 hóa đơn = 290\.000đ/.test(t)); ok(/Chuyển khoản · 4 hóa đơn/.test(t)); ok(/Hóa đơn đã thu4/.test(t)); eq(a.w.document.querySelectorAll('[data-bill]').length, 4);
    a.click('[data-bill="0"]'); let s = a.$('#modalRoot').textContent; ok(/Hóa đơn 1/.test(s) && /2×/.test(s) && /Đã thu100\.000đ/.test(s) && /Mai/.test(s) && /gọi 2 lượt/.test(s) && !/Giảm giá|Chênh lệch/.test(s), s); a.ev('closeModal')();
    a.click('[data-bill="2"]'); s = a.$('#modalRoot').textContent; ok(/Giảm giá−10\.000đ/.test(s) && /tạm gộp/.test(s), s); a.ev('closeModal')();
    a.ev('rReportMonth')(); a.ev('rReportYear')(); ok(!/NaN|undefined/.test(a.$('#view-baocao').textContent));
  });
  await test('Số hóa đơn kiểu cũ bị dùng lại (HD208): không gộp nhầm bàn khác, lần thu khác', async a => {
    const now = Date.now(), at = n => new Date(now - n * 60000).toISOString(), P = (id, ban, n, thu) => Object.assign(row(id, ban, 'thanhtoan'), {ThoiGian: at(n), TongTien: 50000, MaHD: 'HD208', GioThu: at(thu)});
    a.srv.orders = [P('A1', 'B01', 9, 5), P('A2', 'B01', 8, 5), P('A3', 'B02', 7, 5), P('A4', 'B01', 3, 1)]; a.srv.details = ['A1', 'A2', 'A3', 'A4'].map(i => det(i, 'M45', 1)); a.merge();
    eq(a.ev('salesBills(salesAll())').map(b => [b.table, b.rounds.length, b.est]).sort(), [['B01', 1, false], ['B01', 2, false], ['B02', 1, false]]);
  });
  await test('Thu tiền gửi kèm số hóa đơn, mất mạng gửi lại vẫn đúng số; máy vừa thu gộp đúng ngay', async a => {
    a.srv.orders = [row('DH1', 'B01'), row('DH2', 'B01')]; a.srv.details = [det('DH1', 'M45', 1), det('DH2', 'M46', 1)]; a.merge();
    a.srv.down = true; a.ev('openPay')('B01'); a.click('#payConfirm'); await wait(20); const id = a.ev('BILLS[0].id'); eq(a.ev('todayBillCount()'), 1);
    const e = Object.values(a.ev('HB_OUTBOX')).find(x => x.kind === 'pay'); eq([e.payload.billId, e.payload.orders], [id, ['DH1', 'DH2']]);
  });

  /* --- BÀN VÀ MÓN QUÁN TỰ SỬA (lỗi 28/12: thêm xong vài phút tự mất) --- */
  const store = a => Object.fromEntries(Object.entries(a.w.localStorage));
  const addDish = (a, n, p) => { a.ev('dishForm')(null); a.$('#fName').value = n; a.$('#fPrice').value = p; a.click('#fSave'); };
  const reload = async (a, f) => { const b = await boot({storage: store(a)}); try { f(b); eq(b.errors, []); } finally { b.close(); } };
  await test('Thêm bàn, thêm món, sửa giá, xóa món, báo hết: tải lại trang vẫn còn và đã gửi lên Sheet', async a => {
    a.ev('tableForm')(null); a.$('#tName').value = 'Sân 1'; a.$('#tId').value = 'S01'; a.$('#tZone').value = 'Sân'; a.click('#tSave');
    addDish(a, 'Món thử', '12000'); a.ev('dishForm')(a.ev("menuById('M45')")); a.$('#fPrice').value = '77000'; a.click('#fSave');
    a.ev('go')('thucdon'); a.click('[data-del="M46"]'); a.click('#cfDel'); const x = a.$('[data-out="M47"]'); x.checked = false; x.dispatchEvent(new a.w.Event('change')); await wait(60);
    const keys = a.sent('saveconfig').flatMap(p => p.rows.map(r => r.Khoa)); ok(['Ban.S01', 'Mon.M45', 'Mon.M46', 'Mon.M47'].every(k => keys.includes(k)), keys.join()); eq(a.ev('Object.keys(EDIT_WAIT).length'), 0);
    await reload(a, b => { eq([b.ev("banLabel('S01')"), b.ev("menuById('M45').price"), b.ev("menuById('M47').out")], ['Sân 1', 77000, true]); const l = b.ev('MENU_OVERRIDE="day"; menuItemsNow()'); ok(l.some(m => m.name === 'Món thử') && !l.some(m => m.id === 'M46')); });
  });
  await test('Mất mạng lúc thêm món: giữ trên máy và tự gửi lại khi có mạng', async a => {
    a.srv.down = true; addDish(a, 'Món thử', '12000'); await wait(20); eq(a.sent('saveconfig').length, 0); eq(a.ev('Object.keys(EDIT_WAIT).length'), 1);
    a.srv.down = false; a.ev('editPush')(); await wait(20); eq(a.sent('saveconfig').length, 1); eq(a.ev('Object.keys(EDIT_WAIT).length'), 0);
  });
  await test('Cấu hình cũ trên Sheet không đè thay đổi mới hơn trên máy; bản mới hơn thì nhận', async a => {
    a.ev('editSave')('Mon.M45', {price: 90000}); await wait(20); const pull = async (price, at) => { a.srv.config = [{Khoa: 'Mon.M45', GiaTri: JSON.stringify({price, at})}]; await a.ev('hbPullMenuConfig')(); return a.ev("menuById('M45').price"); };
    eq(await pull(1000, 5), 90000); eq(await pull(95000, Date.now() + 60000), 95000);
  });
  await test('Món máy này chưa biết vẫn hiện ở bếp và tính tiền, không bị bỏ khỏi đơn', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'MZZ9', 2, 'cho', {TenMon: 'Món máy khác <b>', DonGia: 30000})]; a.merge();
    eq(a.ev("ordersOfTable('B01')[0].items.length"), 1); eq(a.ev("menuById('MZZ9').name"), 'Món máy khác b'); a.ev('go')('bep'); ok(/Món máy khác/.test(a.$('#view-bep').textContent)); ok(!a.ev('menuItemsNow()').some(m => m.id === 'MZZ9'));
  });
  await test('Bàn Mang về và đồ uống có sẵn, đồ uống bán cả menu đêm, đơn mang về ghi kênh Mang đi', a => {
    for(const m of ['day', 'night']){ a.ev('MENU_OVERRIDE="' + m + '"'); eq(a.ev("menuItemsNow().filter(m => m.cat === 'Đồ uống').map(m => m.price)"), [13000, 78000, 117000, 15000, 15000, 10000, 20000, 70000, 70000, 70000]); ok(a.ev("menuCatsNow().includes('Đồ uống')")); }
    a.ev('staffAddItems')('MV'); a.click('[data-sinc="U01"]'); a.click('#staffConfirm'); eq([a.ev("ordersOfTable('MV')[0].src"), a.ev("tableSpeak('MV')")], ['Mang đi', 'Mang về']);
  });
  await test('Dữ liệu bàn/món lạ trong cấu hình không chèn được mã', async a => {
    a.srv.config = [{Khoa: 'Ban.X1', GiaTri: JSON.stringify({name: '<img id=bad src=x>', zone: '<img id=bad>', at: 9})}, {Khoa: 'Mon.X2', GiaTri: JSON.stringify({name: '<img id=bad>', price: 5, img: 'x" onerror="1', at: 9})}, {Khoa: 'Mon.X3', GiaTri: '{hỏng'}];
    await a.ev('hbPullMenuConfig')(); a.ev('go')('ban'); a.ev('go')('thucdon'); ok(!a.$('#bad')); eq(a.ev("menuById('X2').img"), '');
  });
  await test('In từ điện thoại: khai báo đúng khổ giấy từng phiếu; máy tính không bị ép khổ', a => {
    a.srv.orders = [row('DH1', 'B01'), row('DH2', 'B01')]; a.srv.details = [det('DH1', 'M45', 1), det('DH2', 'M46', 1)]; a.merge();
    const rule = () => a.$('#pageRule').textContent, go = () => { a.ev('printKitchen')(['DH1', 'DH2'], true); return rule(); };
    ok(!/size/.test(go()), 'máy tính bị đổi khổ');
    a.w.matchMedia = q => ({matches: /coarse/.test(q)}); a.ev('posPaper=58');
    eq((go().match(/size:58mm \d+mm/g) || []).length, 2); ok(!/auto/.test(rule())); eq(a.$('#posArea').style.display, '');
    a.ev('printTestSlip')(true); ok(/size:58mm \d+mm/.test(rule())); eq(a.w.prints, 3);
  });
  await test('Ghi chú món chỉ in trên phiếu bếp, không in trên hóa đơn', a => {
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1, 'cho', {GhiChu: 'không hành'})]; a.merge();
    a.ev('printKitchen')(['DH1']); ok(/không hành/.test(a.$('#posArea').textContent), 'phiếu bếp mất ghi chú'); a.ev('closeModal')();
    a.ev('openPay')('B01'); a.click('#payConfirm'); a.click('#posBtn');
    ok(/HÓA ĐƠN/.test(a.$('#posArea').textContent)); ok(!/không hành/.test(a.$('#posArea').textContent + a.$('#modalRoot').textContent), 'hóa đơn còn ghi chú');
  });
  await test('In trong Zalo: báo mở bằng Chrome, không im lặng', a => {
    Object.defineProperty(a.w.navigator, 'userAgent', {value: 'Mozilla/5.0 (Linux; Android 14; wv) Zalo', configurable: true});
    a.ev('printTestSlip')(false); ok(/Chrome/.test(a.$('#toastRoot').textContent));
  });

  /* --- GIAO DIỆN --- */
  await test('Xem thử phía khách: màn nào cũng có nút quay về quản lý, phím Esc cũng thoát', a => {
    const open = () => a.$('#guestView').classList.contains('open');
    a.click('#btnGuestMode'); ok(open()); a.click('#guestExit'); ok(!open(), 'chọn bàn: không thoát được');
    a.ev('openGuest')('B01'); a.click('#guestExit'); ok(!open(), 'menu: không thoát được');
    a.ev('openGuest')('B01'); a.click('#gMyOrders'); a.click('#guestExit'); ok(!open(), 'đơn của tôi: không thoát được');
    a.ev('openGuest')('B01'); a.w.document.dispatchEvent(new a.w.KeyboardEvent('keydown', {key: 'Escape'})); ok(!open(), 'Esc không thoát');
    ok(a.$('#aiFab'), 'mất nút trợ lý');
  });
  await test('Khách quét QR thật: không thấy nút quay về và không thoát ra phần quản lý được', a => {
    const vis = () => a.w.getComputedStyle(a.$('#guestBar')).display;
    eq(vis(), 'none'); a.click('#guestExit'); a.w.document.dispatchEvent(new a.w.KeyboardEvent('keydown', {key: 'Escape'}));
    ok(a.$('#guestView').classList.contains('open'), 'khách thoát được ra ngoài');
  }, {hash: '#ban=B01'});
  const QR1 = {hash: '#ban=B01'};
  await test('Khách QR: thanh giỏ hiện nút Xem & đặt món', a => {
    a.click('#phoneRoot [data-inc]'); const b = a.$('#gCartBar').lastElementChild;
    ok(/đặt món/.test(b.textContent)); ok(a.w.getComputedStyle(b).display !== 'none', 'nút bị ẩn');
    a.click('#gCartBar'); ok(a.$('#gPlace'));
  }, QR1);
  await test('Khách QR: chọn nhóm, thêm món, gõ tìm không vẽ lại thanh nhóm và ô tìm', a => {
    const bar = a.$('.g-cats'), inp = a.$('#gSearch'), n = a.w.document.querySelectorAll('.g-item').length;
    a.click('[data-gcat="Rau"]'); ok(a.$('[data-gcat="Rau"]').classList.contains('active')); ok(a.w.document.querySelectorAll('.g-item').length < n);
    a.click('#phoneRoot [data-inc]'); eq(a.$('#gCartBar .n').textContent, '1'); a.click('#phoneRoot [data-dec]'); ok(!a.$('#gCartBar'));
    a.click('[data-gcat="Tất cả"]'); inp.value = 'ngo chien'; inp.dispatchEvent(new a.w.Event('input')); ok(/Ngô chiên/.test(a.$('#gList').textContent));
    ok(a.$('.g-cats') === bar && a.$('#gSearch') === inp, 'đã vẽ lại');
  }, QR1);
  await test('Khách QR: gửi đơn xong về menu thấy đúng số đơn, chỉ hiện 1 thông báo', a => {
    a.click('#phoneRoot [data-inc]'); a.click('#gCartBar'); a.click('#gPlace'); a.click('#gCall2'); eq(a.$('#toastRoot').children.length, 1);
    a.click('#gBackMenu'); ok(/\(1\)/.test(a.$('#gMyOrders').textContent)); ok(!a.$('#gCartBar'));
  }, QR1);
  await test('Nhân viên: danh sách và chấm công là hai tab riêng; công, lương theo đúng tháng của ngày chấm', a => {
    a.ev('HB.staff=[{id:"NV08",name:"Admin Test",role:"Quản lý",phone:"0909999999",pin:"4321",dayWage:200000,allow:100000}]'); a.ev('HB.attend=[]');
    a.ev('go')('nhanvien'); ok(a.$('[data-sedit]') && a.$('#staffAdd')); ok(!a.$('[data-att]'), 'chấm công còn lẫn trong danh sách');
    a.click('[data-stab="cong"]'); ok(a.$('[data-att]')); ok(!a.$('[data-sedit]'));
    a.ev('attDate="2026-12-01"'); a.ev('rNhanVien()'); a.click('[data-att="NV08|nua"]'); ok(/200\.000/.test(a.$('.att-row').textContent), a.$('.att-row').textContent);
    a.click('[data-day="-1"]'); eq(a.$('#attDate').value, '2026-11-30'); ok(!a.$('.att-row .active')); ok(/100\.000/.test(a.$('.att-row').textContent));
    a.click('[data-day="1"]'); ok(a.$('[data-att="NV08|nua"]').classList.contains('active'), 'mất dữ liệu đã chấm');
  });
  await test('Menu trái đủ mọi mục, mỗi mục đúng một lần', a => {
    eq([...a.w.document.querySelectorAll('#sideNav [data-go]')].map(b => b.dataset.go).sort(), a.ev('VIEWS.map(v => v.k)').slice().sort());
  });
  await test('Tổng quan: bàn gọi và bàn chờ thu nằm trong Cần xử lý, bấm là mở bàn; chưa bán thì không hiện món 0 phần', a => {
    a.ev('go')('tongquan'); ok(!/0 phần/.test(a.$('#view-tongquan').textContent)); ok(!a.$('[data-todo]'));
    a.srv.orders = [row('DH1', 'B01')]; a.srv.details = [det('DH1', 'M45', 1, 'xong')]; a.merge(); a.ev('go')('tongquan');
    ok(/54\.000/.test(a.$('[data-todo="B01"]').textContent)); a.click('[data-todo="B01"]'); ok(a.$('#modalRoot [data-act="pay"]'));
    a.ev('closeModal')(); a.click('[data-ovt="B02"]'); ok(a.$('#modalRoot [data-act="staff-add"]'));
  });
  await test('Vai Bếp thấy lời gọi nhưng không có nút mở bàn', a => {
    a.ev('CUR_USER.role="Bếp"'); a.ev('showCallBanner')('B01', 'Xin thanh toán'); ok(a.$('#callBanner')); ok(!a.$('#callBanner .see')); a.click('#callBanner .hide'); ok(!a.$('#callBanner'));
    a.ev('CUR_USER.role="Quản lý"'); a.ev('showCallBanner')('B01', 'Xin thanh toán'); a.click('#callBanner .see'); ok(a.$('#modalRoot .sheet'));
  });

  /* --- PHIÊN BẢN --- */
  await test('Banner bản mới chỉ hiện khi máy đang chạy bản cũ hơn', async a => {
    a.srv.config = [{Khoa: 'AppBuild', GiaTri: '20200101-0000'}]; await a.ev('hbPullMenuConfig')(); ok(!a.$('#hbUpdateBar'), 'báo nhầm');
    a.srv.config = [{Khoa: 'AppBuild', GiaTri: '20991231-0000'}]; await a.ev('hbPullMenuConfig')(); ok(a.$('#hbUpdateBar'), 'không báo');
  });

  console.log('\n' + pass + '/' + (pass + fails.length) + ' đạt');
  process.exit(fails.length ? 1 : 0);
})();
