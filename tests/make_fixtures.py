import sqlite3, os, hashlib, shutil, zipfile, struct, zlib, sys
OUT=sys.argv[1]
shutil.rmtree(OUT, ignore_errors=True)
UDID='00008030-001A2B3C4D5E6F70'
B=os.path.join(OUT,'Backup',UDID); os.makedirs(B)
EPOCH=978307200
def ns(unix): return int((unix-EPOCH)*1e9)
def png(w=40,h=30,rgb=(200,60,60)):
    raw=b''.join(b'\x00'+bytes(rgb)*w for _ in range(h))
    def ch(t,d): return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+ch(b'IDAT',zlib.compress(raw))+ch(b'IEND',b'')
files=[]  # (domain, rel, bytes)
def add(domain, rel, data): files.append((domain,rel,data))
def mkdb(path, script, rows=None):
    if os.path.exists(path): os.remove(path)
    c=sqlite3.connect(path); c.executescript(script)
    if rows: rows(c)
    c.commit(); c.close(); return open(path,'rb').read()
tmp=OUT+'/tmp.db'
def attributed(text):
    b=text.encode()
    ln=bytes([len(b)]) if len(b)<0x80 else b'\x81'+struct.pack('<H',len(b))
    return b'\x04\x0bstreamtyped\x81\xe8\x03\x84\x01@\x84\x84\x84\x12NSAttributedString\x00\x84\x84\x08NSObject\x00\x85\x92\x84\x84\x84\x08NSString\x01\x94\x84\x01+'+ln+b+b'\x86\x84\x02iI\x01\x05\x92'
T0=1717200000  # 1 Jun 2024
def sms(c):
    c.executemany('INSERT INTO handle(ROWID,id,service) VALUES(?,?,?)',[(1,'+61412345678','iMessage'),(2,'+61412345678','SMS'),(3,'landlord@example.com','iMessage'),(4,'+61400111222','iMessage')])
    c.executemany('INSERT INTO chat(ROWID,guid,chat_identifier,display_name,service_name) VALUES(?,?,?,?,?)',[
      (1,'iMessage;-;+61412345678','+61412345678','', 'iMessage'),(2,'SMS;-;+61412345678','+61412345678','','SMS'),
      (3,'iMessage;-;landlord@example.com','landlord@example.com','','iMessage'),(4,'iMessage;+;chat999','chat999','Unit 4 Residents','iMessage')])
    c.executemany('INSERT INTO chat_handle_join VALUES(?,?)',[(1,1),(2,2),(3,3),(4,1),(4,4)])
    msgs=[
      (1,'G1','Hi, the hot water system is broken again',None,1,ns(T0),ns(T0+60),0,'iMessage',0,0,0,0),
      (2,'G2','I will send someone Thursday',None,1,ns(T0+3600),0,0,'iMessage',0,0,0,0),
      (3,'G3',None,attributed('Nobody came on Thursday. This is the third week without hot water.'),0,ns(T0+86400*3),0,1,'iMessage',0,0,0,0),
      (4,'G4','Here is the photo of the leak',None,0,ns(T0+86400*3+120),0,1,'iMessage',1,0,0,0),
      (5,'G5','Sent as text message',None,2,ns(T0+86400*4),0,0,'SMS',0,0,0,0),
      (6,'G6','Loved “Here is the photo of the leak”',None,1,ns(T0+86400*3+200),0,0,'iMessage',0,2000,0,0),
      (7,'G7','Rent is due Friday. No excuses.',None,3,ns(T0+86400*5),0,0,'iMessage',0,0,0,0),
      (8,'G8','Meeting at 6 in the foyer',None,4,ns(T0+86400*6),0,0,'iMessage',0,0,0,0),
      (9,'G9','I will be there',None,0,ns(T0+86400*6+300),0,1,'iMessage',0,0,0,0),
    ]
    c.executemany('INSERT INTO message(ROWID,guid,text,attributedBody,handle_id,date,date_read,is_from_me,service,cache_has_attachments,associated_message_type,item_type,date_retracted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',msgs)
    c.executemany('INSERT INTO chat_message_join VALUES(?,?)',[(1,1),(1,2),(1,3),(1,4),(2,5),(1,6),(3,7),(4,8),(4,9)])
    c.execute("INSERT INTO attachment(ROWID,guid,filename,mime_type,transfer_name,total_bytes) VALUES(1,'AT1','~/Library/SMS/Attachments/ab/11/AT1/IMG_0001.png','image/png','IMG_0001.png',0)")
    c.execute("INSERT INTO message_attachment_join VALUES(4,1)")
add('HomeDomain','Library/SMS/sms.db', mkdb(tmp,'''
CREATE TABLE handle(ROWID INTEGER PRIMARY KEY,id TEXT,service TEXT);
CREATE TABLE chat(ROWID INTEGER PRIMARY KEY,guid TEXT,chat_identifier TEXT,display_name TEXT,service_name TEXT);
CREATE TABLE chat_handle_join(chat_id INT,handle_id INT);
CREATE TABLE chat_message_join(chat_id INT,message_id INT);
CREATE TABLE message(ROWID INTEGER PRIMARY KEY,guid TEXT,text TEXT,attributedBody BLOB,handle_id INT,date INT,date_read INT,date_delivered INT,is_from_me INT,service TEXT,cache_has_attachments INT,associated_message_type INT,item_type INT,date_retracted INT,date_edited INT,other_handle INT,subject TEXT);
CREATE TABLE attachment(ROWID INTEGER PRIMARY KEY,guid TEXT,filename TEXT,mime_type TEXT,transfer_name TEXT,total_bytes INT);
CREATE TABLE message_attachment_join(message_id INT,attachment_id INT);
''',sms))
add('MediaDomain','Library/SMS/Attachments/ab/11/AT1/IMG_0001.png',png())
add('HomeDomain','Library/AddressBook/AddressBook.sqlitedb', mkdb(tmp,'''
CREATE TABLE ABPerson(ROWID INTEGER PRIMARY KEY,First TEXT,Last TEXT,Organization TEXT,Nickname TEXT);
CREATE TABLE ABMultiValue(UID INTEGER PRIMARY KEY,record_id INT,property INT,value TEXT);
INSERT INTO ABPerson VALUES(1,'Dave','Landlord',NULL,NULL),(2,NULL,NULL,'Acme Realty',NULL),(3,'Priya','Neighbour',NULL,NULL);
INSERT INTO ABMultiValue(record_id,property,value) VALUES(1,3,'0412 345 678'),(2,4,'landlord@example.com'),(3,3,'+61 400 111 222');
'''))
add('HomeDomain','Library/CallHistoryDB/CallHistory.storedata', mkdb(tmp,f'''
CREATE TABLE ZCALLRECORD(Z_PK INTEGER PRIMARY KEY,ZUNIQUE_ID TEXT,ZADDRESS BLOB,ZDATE REAL,ZDURATION REAL,ZORIGINATED INT,ZANSWERED INT,ZCALLTYPE INT,ZNAME TEXT);
INSERT INTO ZCALLRECORD VALUES(1,'C1','+61412345678',{T0+86400*2-EPOCH},245,1,1,1,NULL),(2,'C2','+61412345678',{T0+86400*3+500-EPOCH},0,0,0,1,NULL);
'''))
def wa(c):
    pass
add('AppDomainGroup-group.net.whatsapp.WhatsApp.shared','ChatStorage.sqlite', mkdb(tmp,f'''
CREATE TABLE ZWACHATSESSION(Z_PK INTEGER PRIMARY KEY,ZCONTACTJID TEXT,ZPARTNERNAME TEXT);
CREATE TABLE ZWAMESSAGE(Z_PK INTEGER PRIMARY KEY,ZSTANZAID TEXT,ZCHATSESSION INT,ZISFROMME INT,ZTEXT TEXT,ZMESSAGEDATE REAL,ZFROMJID TEXT,ZGROUPMEMBER INT,ZMEDIAITEM INT,ZMESSAGETYPE INT);
CREATE TABLE ZWAGROUPMEMBER(Z_PK INTEGER PRIMARY KEY,ZMEMBERJID TEXT,ZCONTACTNAME TEXT,ZCHATSESSION INT);
CREATE TABLE ZWAMEDIAITEM(Z_PK INTEGER PRIMARY KEY,ZMEDIALOCALPATH TEXT,ZTITLE TEXT,ZFILESIZE INT);
INSERT INTO ZWACHATSESSION VALUES(1,'61412345678@s.whatsapp.net','Dave L');
INSERT INTO ZWAMEDIAITEM VALUES(1,'Media/61412345678@s.whatsapp.net/a/b/receipt.png',NULL,0);
INSERT INTO ZWAMESSAGE VALUES(1,'WA1',1,0,'Can we talk on WhatsApp instead',{T0+86400*7-EPOCH},'61412345678@s.whatsapp.net',NULL,NULL,0),
 (2,'WA2',1,1,'Sure. Here is the plumber receipt',{T0+86400*7+60-EPOCH},NULL,NULL,1,1);
'''))
add('AppDomainGroup-group.net.whatsapp.WhatsApp.shared','Message/Media/61412345678@s.whatsapp.net/a/b/receipt.png',png(rgb=(40,160,80)))
# Manifest
def man(c):
    for d,r,data in files:
        fid=hashlib.sha1(f'{d}-{r}'.encode()).hexdigest()
        os.makedirs(os.path.join(B,fid[:2]),exist_ok=True)
        open(os.path.join(B,fid[:2],fid),'wb').write(data)
        c.execute('INSERT INTO Files VALUES(?,?,?,1,NULL)',(fid,d,r))
mkdb(os.path.join(B,'Manifest.db'),'CREATE TABLE Files(fileID TEXT PRIMARY KEY,domain TEXT,relativePath TEXT,flags INT,file BLOB);',man)
os.remove(tmp)
open(os.path.join(B,'Info.plist'),'w').write('<?xml version="1.0"?><plist version="1.0"><dict><key>Device Name</key><string>Test iPhone</string><key>Last Backup Date</key><date>2024-06-20T10:00:00Z</date><key>Phone Number</key><string>+61 499 000 000</string></dict></plist>')
# WhatsApp export zip (Android style, day-first, with media)
txt='''20/06/2024, 9:15 am - Messages and calls are end-to-end encrypted. No one outside of this chat can read them.
20/06/2024, 9:16 am - Sam Builder: Quote for the fence is $4,200
20/06/2024, 9:17 am - Shannon: That's more than we agreed
on the phone last week
20/06/2024, 9:20 am - Sam Builder: IMG-20240620-WA0001.png (file attached)
20/06/2024, 9:21 am - Shannon: <Media omitted>
'''
with zipfile.ZipFile(os.path.join(OUT,'WhatsApp Chat with Sam Builder.zip'),'w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('WhatsApp Chat with Sam Builder.txt',txt); z.writestr('IMG-20240620-WA0001.png',png(rgb=(30,60,200)))
# Android XML
import base64
open(os.path.join(OUT,'sms-20240701.xml'),'w').write(f'''<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<smses count="3">
<sms protocol="0" address="+61 433 222 111" date="{(T0+86400*10)*1000}" type="1" body="Your bond refund has been lodged" contact_name="Bond Office" />
<sms protocol="0" address="+61 433 222 111" date="{(T0+86400*10+600)*1000}" type="2" body="Thanks, how long will it take?" contact_name="Bond Office" />
<mms date="{(T0+86400*11)*1000}" msg_box="1" address="+61433222111" contact_name="Bond Office"><parts><part ct="text/plain" text="Form attached"/><part ct="image/png" cl="form.png" data="{base64.b64encode(png(rgb=(120,120,0))).decode()}"/></parts><addrs><addr address="+61433222111" type="137"/></addrs></mms>
</smses>''')
open(os.path.join(OUT,'calls-20240701.xml'),'w').write(f'''<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<calls count="1"><call number="+61433222111" duration="95" date="{(T0+86400*10+1200)*1000}" type="2" contact_name="Bond Office" /></calls>''')
print('ok')
