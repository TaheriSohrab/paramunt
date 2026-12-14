apt install
apt update
apt install pm2
apt install nginx
apt install node
apt update
apt install -y curl ca-certificates
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
npm install -g pm2
echo "# paramunt" >> README.md
git init
git add README.md
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/TaheriSohrab/paramunt.git
git push -u origin main
mkdir paramunt
