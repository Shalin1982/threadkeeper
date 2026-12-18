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
      (10,'G10','Photo of the new heater',None,1,ns(T0+86400*4+600),0,0,'iMessage',1,0,0,0),
    ]
    c.executemany('INSERT INTO message(ROWID,guid,text,attributedBody,handle_id,date,date_read,is_from_me,service,cache_has_attachments,associated_message_type,item_type,date_retracted) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',msgs)
    c.executemany('INSERT INTO chat_message_join VALUES(?,?)',[(1,1),(1,2),(1,3),(1,4),(2,5),(1,6),(3,7),(4,8),(4,9),(1,10)])
    c.execute("INSERT INTO attachment(ROWID,guid,filename,mime_type,transfer_name,total_bytes) VALUES(1,'AT1','~/Library/SMS/Attachments/ab/11/AT1/IMG_0001.png','image/png','IMG_0001.png',0)")
    c.execute("INSERT INTO message_attachment_join VALUES(4,1)")
    c.execute("INSERT INTO attachment(ROWID,guid,filename,mime_type,transfer_name,total_bytes) VALUES(2,'AT2','~/Library/SMS/Attachments/cd/12/AT2/IMG_0002.HEIC','image/heic','IMG_0002.HEIC',0)")
    c.execute("INSERT INTO message_attachment_join VALUES(10,2)")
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
# A real 120x90 HEIC photo (orange with a blue stripe), as iPhones save them.
import base64 as _b64
add('MediaDomain','Library/SMS/Attachments/cd/12/AT2/IMG_0002.HEIC',_b64.b64decode('AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVdtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABewABAAAAAAAAAF0AAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA12lwcnAAAAC4aXBjbwAAAHlodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQAsQgEBA3AAAAMAkAAAAwAAAwAeoDyBh8mW6kkprm4CGgwIAAADAMgAAAMACEBiAAEAB0QBwXKwIkAAAAATY29scm5jbHgAAQANAAaAAAAAFGlzcGUAAAAAAAAAeAAAAFoAAAAQcGl4aQAAAAADCAgIAAAAF2lwbWEAAAAAAAAAAQABBIECAwQAAABlbWRhdAAAAFkoAa8TgHjq/Is6U6HDTv/iNR//ie54fTYkjJM8IEVDf9eR9jwXxYlADJGBr/6k3g4scRDUg+FqUo42jV5bzTxiaHZnlxWErDP5HbAAAASQKEzvDc5v/rUBQw=='))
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
# ---- write the backup twice: plain, and encrypted the way iOS 10.2+ does it
import plistlib
from cryptography.hazmat.primitives.keywrap import aes_key_wrap
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives import padding
PASSWORD=b'test-password'
def cbc(key, data):
    p=padding.PKCS7(128).padder(); data=p.update(data)+p.finalize()
    e=Cipher(algorithms.AES(key), modes.CBC(b'\0'*16)).encryptor(); return e.update(data)+e.finalize()
def tlv(tag, v):
    if isinstance(v,int): v=struct.pack('>I',v)
    return tag+struct.pack('>I',len(v))+v
def write_backup(bdir, enc):
    os.makedirs(bdir, exist_ok=True)
    if enc:
        dpsl, salt = os.urandom(20), os.urandom(20)
        pk=hashlib.pbkdf2_hmac('sha1', hashlib.pbkdf2_hmac('sha256', PASSWORD, dpsl, 1000, 32), salt, 1000, 32)
        ckeys={c: os.urandom(32) for c in range(1,12)}
        kb=tlv(b'VERS',4)+tlv(b'TYPE',1)+tlv(b'UUID',os.urandom(16))+tlv(b'HMCK',os.urandom(40))+tlv(b'WRAP',0)+tlv(b'SALT',salt)+tlv(b'ITER',1000)+tlv(b'DPWT',1)+tlv(b'DPIC',1000)+tlv(b'DPSL',dpsl)
        for c,k in ckeys.items():
            kb+=tlv(b'UUID',os.urandom(16))+tlv(b'CLAS',c)+tlv(b'WRAP',3)+tlv(b'KTYP',0)+tlv(b'WPKY',aes_key_wrap(pk,k))
    def man(c):
        for d,r,data in files:
            fid=hashlib.sha1(f'{d}-{r}'.encode()).hexdigest()
            os.makedirs(os.path.join(bdir,fid[:2]),exist_ok=True)
            meta=None
            if enc:
                fk=os.urandom(32); cls=3
                meta=plistlib.dumps({'$version':100000,'$archiver':'NSKeyedArchiver','$top':{'root':plistlib.UID(1)},
                  '$objects':['$null',{'$class':plistlib.UID(4),'EncryptionKey':plistlib.UID(2),'ProtectionClass':cls,'Size':len(data),'RelativePath':plistlib.UID(5)},
                    {'$class':plistlib.UID(3),'NS.data':struct.pack('<I',cls)+aes_key_wrap(ckeys[cls],fk)},
                    {'$classname':'NSMutableData','$classes':['NSMutableData','NSData','NSObject']},
                    {'$classname':'MBFile','$classes':['MBFile','NSObject']}, r]}, fmt=plistlib.FMT_BINARY)
                data=cbc(fk,data)
            open(os.path.join(bdir,fid[:2],fid),'wb').write(data)
            c.execute('INSERT INTO Files VALUES(?,?,?,1,?)',(fid,d,r,meta))
    mpath=os.path.join(bdir,'Manifest.db')
    mkdb(mpath,'CREATE TABLE Files(fileID TEXT PRIMARY KEY,domain TEXT,relativePath TEXT,flags INT,file BLOB);',man)
    info={'Device Name':'Test iPhone'+(' (encrypted)' if enc else ''),'Last Backup Date':__import__('datetime').datetime(2024,6,20,10,0,0),'Phone Number':'+61 499 000 000','Product Version':'17.5'}
    open(os.path.join(bdir,'Info.plist'),'wb').write(plistlib.dumps(info))
    mp={'IsEncrypted':bool(enc),'Version':'10.0'}
    if enc:
        mk=os.urandom(32)
        plain=open(mpath,'rb').read()
        open(mpath,'wb').write(cbc(mk,plain))
        mp.update(BackupKeyBag=kb, ManifestKey=struct.pack('<I',4)+aes_key_wrap(ckeys[4],mk))
    open(os.path.join(bdir,'Manifest.plist'),'wb').write(plistlib.dumps(mp, fmt=plistlib.FMT_BINARY))
write_backup(B, False)
write_backup(os.path.join(OUT,'EncryptedBackup','00008030-ENCRYPTED00000'), True)
os.remove(tmp)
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

# ---- Case scenario (Android export): messages from a former partner, for the case builder test.
# Times are Brisbane time (UTC+10, no daylight saving).
import datetime as _dt, html as _html
def bne(y,mo,d,h,mi): return int((_dt.datetime(y,mo,d,h,mi,tzinfo=_dt.timezone(_dt.timedelta(hours=10)))).timestamp()*1000)
J='+61 411 000 999'
case=[  # (time, type 1=received 2=sent, body)
 (bne(2025,1,10,9,0),1,'Picking the kids up at 3 as agreed'),
 (bne(2025,1,10,9,5),2,'Ok see you then'),
 (bne(2025,1,10,9,6),1,'Liked “Ok see you then”'),  # a reaction quotes the user's own words: never scanned
 (bne(2025,1,12,17,0),1,'Where are you'),            # everyday phrase, answered: counted, not listed
 (bne(2025,1,12,17,3),2,'At the shops, home soon'),
 (bne(2025,1,20,12,0),1,'where are you, lunch is ready'),
 (bne(2025,1,18,20,15),1,"You're a useless pathetic excuse for a mother"),
 (bne(2025,1,25,13,0),1,"Why is your location off? Turn it back on now"),
 (bne(2025,2,2,18,30),1,"You don't need money. I'll decide what you spend. I've cancelled your card."),
 (bne(2025,2,2,18,45),2,'Please stop contacting me. Only contact me through my lawyer.'),
 (bne(2025,2,8,23,10),1,"I'm outside your house"),
 (bne(2025,2,8,23,14),1,'Answer your phone. Answer me NOW'),
 (bne(2025,2,8,23,20),1,'I know where you were today. I saw your car at the shops at 2pm.'),
 (bne(2025,2,8,23,30),1,'Open the door'),
 (bne(2025,2,8,23,41),1,"If you take the kids to your mum's I will make you regret it. You'll never see them again."),
 (bne(2025,2,8,23,55),1,"I'll smash your car"),
 (bne(2025,3,5,1,20),1,"You're not allowed to see your sister anymore"),
 (bne(2025,3,6,8,0),1,'Give me your phone passcode or I will tell everyone what you really are'),
 (bne(2025,3,7,21,0),1,'Where are you'),            # a run of three in twenty minutes with no reply: listed for review
 (bne(2025,3,7,21,10),1,'Where are you??'),
 (bne(2025,3,7,21,20),1,"Why aren't you answering"),
 (bne(2025,3,9,9,0),2,'The kids are fine. Please use the lawyer.'),
 # For the "how the other side may read this thread" check: a request from them, and the user's own side.
 (bne(2025,3,10,8,0),1,'Please keep all communication to email from now on.'),
 (bne(2025,3,10,8,30),2,'Fine. But you are a pathetic liar and you know it.'),
 (bne(2025,3,11,9,0),2,'Can you confirm pick up on Friday'),
]
open(os.path.join(OUT,'case-sms.xml'),'w').write('<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<smses count="%d">\n'%len(case)+''.join(
 f'<sms protocol="0" address="{J}" date="{t}" type="{ty}" body="{_html.escape(b, quote=True)}" contact_name="Jordan Ex" />\n' for t,ty,b in case)+'</smses>')
calls=[(bne(2025,2,8,23,0),0,3),(bne(2025,2,8,23,5),0,3),(bne(2025,2,8,23,12),0,3),(bne(2025,1,10,8,50),62,1)]
open(os.path.join(OUT,'case-calls.xml'),'w').write('<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>\n<calls count="%d">'%len(calls)+''.join(
 f'<call number="+61411000999" duration="{d}" date="{t}" type="{ty}" contact_name="Jordan Ex" />' for t,d,ty in calls)+'</calls>')
