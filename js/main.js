const headerHamburg = document.querySelector('.header-hamburg');
const navbox = document.querySelector('.navmenu-box');
headerHamburg.addEventListener('click',() => {
    navbox.classList.toggle('hide');
});